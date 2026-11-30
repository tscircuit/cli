# Signal-integrity PCB channel simulation

When loaded Circuit JSON contains one or more `simulation_pcb_transient_channel_simulation` records, `tsci simulate <file>` runs `RoutedPipelineSolver` from `@tscircuit/signal-integrity-pipeline`. It extracts routed copper geometry over reference planes, solves 2D cross-section RLGC matrices, compiles local IBIS models, assembles coupled transmission-line SPICE ladders, and runs native `ngspice` once per channel simulation, writing the artifacts to a fresh directory.

Circuits without `simulation_pcb_transient_channel_simulation` records continue to run on the analog SPICE engine (`@tscircuit/eecircuit-engine`) and print a result table to stdout. PCB channel simulations and analog `simulation_experiment` entries cannot be combined in the same file.

## Prerequisites

- **Native `ngspice` on `PATH`**: invoked via `createNativeSolver()` with `OMP_NUM_THREADS=1` and `SPICE_ASCIIRAWFILE=1` in sequential isolated temp directories. The CLI never downloads or installs `ngspice`.
- **Local `.ibs` files**: every file referenced by `simulation_ibis_model` must exist on disk; asset `url` fields are not fetched.
- **Compatible project runtime for TSX inputs**: rendering `.tsx` directly uses the project's installed `tscircuit` runtime, which must support `<simulation.pcbtransientchannelsimulation>`, `<simulation.pcbdriverreceiverchannel>`, and `<simulation.ibismodel>` (`@tscircuit/core >= 0.0.2409`, `@tscircuit/props >= 0.0.746`, `circuit-json >= 0.0.561`).

## Minimal TSX example

Place `<simulation.pcbtransientchannelsimulation>` directly under `<board>`, with explicit stackup dielectric constants (such as `fabricatorPreset="jlcpcb_standard"`), a reference plane, routed traces, and `<simulation.ibismodel>` declarations for the endpoint chips:

```tsx
import { simulation } from "@tscircuit/core"

const refs = { pullup: "VCC", pulldown: "GND", powerClamp: "VCC", groundClamp: "GND" }
const inverterIbis = {
  ibisModelAsset: {
    project_relative_path: "models/sn74lvc1g04.ibs",
    url: "./models/sn74lvc1g04.ibs",
    mimetype: "text/plain",
  },
  ibisComponentName: "LVC1G04_DBV",
  ibisPinNameToPortLabel: { "2": "A", "3": "GND", "4": "Y", "5": "VCC" },
  ibisPinNameToModelName: { "2": "LVC1G04_IN_33", "4": "LVC1G04_OUT_33" },
  ibisPinNameToReferencePortLabels: { "2": refs, "4": refs },
}
const inverterPins = { pin1: "NC", pin2: "A", pin3: "GND", pin4: "Y", pin5: "VCC" }

export default () => (
  <board width="40mm" height="20mm" layers={2} fabricatorPreset="jlcpcb_standard">
    <chip name="TX" manufacturerPartNumber="SN74LVC1G04DBV" footprint="sot23_5" pcbX={-15} pinLabels={inverterPins} />
    <chip name="RX" manufacturerPartNumber="SN74LVC1G04DBV" footprint="sot23_5" pcbX={15} pinLabels={inverterPins} />
    <simulation.ibismodel componentRef=".TX" {...inverterIbis} />
    <simulation.ibismodel componentRef=".RX" {...inverterIbis} />
    <trace from=".TX > .VCC" to="net.VCC" />
    <trace from=".TX > .GND" to="net.GND" />
    <trace from=".RX > .VCC" to="net.VCC" />
    <trace from=".RX > .GND" to="net.GND" />
    <trace from=".TX > .Y" to=".RX > .A" />
    <copperpour connectsTo="net.GND" layer="bottom" unbroken />
    <simulation.pcbtransientchannelsimulation name="DATA_TEST" bitRate="20Mbps">
      <simulation.pcbdriverreceiverchannel name="DATA" driverRef=".TX > .Y" receiverRef=".RX > .A" />
    </simulation.pcbtransientchannelsimulation>
  </board>
)
```

Run from the project containing `models/sn74lvc1g04.ibs`:

```sh
tsci simulate board.circuit.tsx
```

When a board declares more than one `<simulation.pcbtransientchannelsimulation>`, give each a `name`. Differential channels pass `{ p: "...", n: "..." }` for `driverRef` and `receiverRef`. Output-capable pins inside the copper scope that do not drive a declared channel require `aggressorPattern` (`"0"`, `"1"`, `"clock"`, `"prbs7"`, etc.) or `aggressorDisabled` on `<simulation.pcbtransientchannelsimulation>`.

## Input forms

- **TSX / source file** (`tsci simulate board.circuit.tsx`): any file not ending in `.json` or `.json.gz` is rendered via `generateCircuitJson` using the project's `tscircuit` runtime and platform config.
- **Raw Circuit JSON** (`tsci simulate board.json`): a `.json` array of Circuit JSON records.
- **Gzip Circuit JSON** (`tsci simulate board.json.gz`): a gzip-compressed `.json.gz` array of Circuit JSON records.
- **JSON wrapper** (`tsci simulate inputs/run.json`): a `.json` (or `.json.gz`) object with a string `circuit` field pointing to a `.json` or `.json.gz` Circuit JSON file:

```json
{
  "circuit": "../board.json.gz"
}
```

The `circuit` path resolves relative to the wrapper file's directory. Extra fields on the wrapper object are ignored.

## IBIS asset path resolution

`loadIbisSources` reads each unique `ibis_model_asset.project_relative_path` from `simulation_ibis_model` records relative to `baseDir`:

- **Direct inputs (TSX, `.json`, `.json.gz`)**: `baseDir` is the project root, found by walking up from the input file's directory to the nearest `package.json` (falling back to the current working directory if the file is inside it, or the input file's directory otherwise).
- **JSON wrapper inputs**: `baseDir` is the wrapper file's directory.

Asset paths must be relative POSIX paths without `\`, `:`, NUL, leading `/`, empty segments, `.`, or `..`. Symlinks are resolved with `realpath` and must remain inside `baseDir`. Files must be plain UTF-8 `.ibs` text; ZIP archives and HTML files are rejected.

## Flags

| Option | Effect |
| --- | --- |
| `--output <directory>` | Fresh output directory (resolved from the current working directory). Rejected for analog experiments. |
| `--disable-parts-engine` | Sets `partsEngineDisabled: true` when rendering TSX/source inputs (merged after `tscircuit.config.ts`/`.js` `platformConfig`). Unused for `.json`/`.json.gz` inputs. |

When `--output` is omitted, results go to `<projectDir>/.tscircuit/simulation-<name>-<timestamp>`, where `<name>` is the project-relative stem with trailing `(.board|.circuit)?.(tsx|ts|jsx|js|json|json.gz)` stripped and characters outside `[a-z0-9_-]` replaced with `-` (max 120 characters, defaulting to `circuit`), and `<timestamp>` is `Date.now()` in milliseconds.

## Output directory contents

If the target directory already exists, the command fails without touching it. If IBIS loading, planning, or `ngspice` fails after creation, the CLI removes the newly created directory. On success, it writes the `RoutedPipelineSolver` artifact map and prints `Simulation results written to <outputDir>`:

- `stages.json` — ordered names of the six routed pipeline stages.
- `transient-channel-simulation-plan.json` — planned channel simulation IDs, names, warnings, and SHA-256 hashes of loaded IBIS assets.
- `channelSimulations/<id>/` — one directory per `simulation_pcb_transient_channel_simulation_id`:
  - `capture.json` — completed transient waveforms (`timestampsSeconds`, per-probe `name`, `sourcePortId`, `voltageLevels`, `qualification`, `waveformSha256`).
  - `simulation.cir` and `evidence.json` — assembled SPICE transient deck and network/route evidence.
  - `copper-geometry-extraction.json` and `scope.json` — extracted routed copper geometry and copper scope.
  - `transmission-line-rlgc.json` — 2D cross-section RLGC matrices, wire sections, and pair couplings.
  - `electrical-node-map.json` — SPICE node mapping and channel reference port.
  - `inputs/ibis/<model-id>.ibs`, `vendor-sources.json`, and `native-ibis-assembly.json` — validated IBIS sources, hashes, and compiled buffer metadata.
  - `solver/simulation.cir`, `solver/waveform.raw`, `solver/ngspice.stdout.log`, `solver/ngspice.stderr.log`, and `solver/ngspice.request.json` — `ngspice` inputs, ASCII raw waveforms, logs, and request record.

## Migrating from `pcb_spice` and `--solver-timeout-ms`

- Replace `<analog.transientsimulation spiceEngine="pcb_spice" ... />` with `<simulation.pcbtransientchannelsimulation>` and `<simulation.pcbdriverreceiverchannel>`, then regenerate Circuit JSON.
- Remove legacy `PipelineModeling` definitions (`MainComponent.modeling` on TSX exports or `modeling` properties in JSON wrappers); channel setup now comes from Circuit JSON records.
- Remove `--solver-timeout-ms` from commands and scripts; `createNativeSolver()` in `@tscircuit/signal-integrity-pipeline/node` has no per-process timeout option.
- Move any analog `simulation_experiment` entries into separate files from `simulation_pcb_transient_channel_simulation` entries.

## Common errors

| Error | Cause / fix |
| --- | --- |
| `Replace spiceEngine="pcb_spice" with <simulation.pcbtransientchannelsimulation> and regenerate Circuit JSON` | Input still contains a `simulation_experiment` with `spice_engine: "pcb_spice"`. |
| `Run PCB channel simulations and analog experiments in separate entries` | Input mixes `simulation_pcb_transient_channel_simulation` and `simulation_experiment` records. |
| `--output requires a PCB transient channel simulation` | `--output` was passed for an analog experiment. |
| `Use a fresh output directory: <dir>` | `--output` points to an existing directory; remove it or pick a new path. |
| `Expected Circuit JSON records or a pipeline JSON entry with a circuit path` | `.json`/`.json.gz` input is neither a Circuit JSON array nor an object with a string `circuit` path. |
| `ENOENT`, `Expected a safe project-relative file path`, or `File must remain inside <root>` | IBIS file in `project_relative_path` is missing under `baseDir`, uses invalid path syntax, or symlinks outside `baseDir`. |
| `ngspice: ...` spawn failure | `ngspice` is not installed or not on `PATH`. |
| `<name>: require distinct named signals` | Channel simulation has no `simulation_pcb_driver_receiver_channel` records or has duplicate names/IDs. |
| `Aggressors <pins> need a declared state. Set aggressorPattern or aggressorDisabled.` | Output-capable pin in copper scope does not drive a declared channel; set `aggressorPattern` or `aggressorDisabled`. |
| `<simulation.pcbtransientchannelsimulation> needs explicit stackup dielectric constants.` | Board lacks dielectric constants; add `fabricatorPreset` or a `pcb_stackup` with dielectric constants. |
| `Signal "<name>": branched routes are not supported yet.` | Channel trace branches across more than two ports or multiple `pcb_trace` records. |

## Sources

- [`cli/simulate/register.ts`](../cli/simulate/register.ts)
- [`cli/simulate/load-analog-input.ts`](../cli/simulate/load-analog-input.ts)
- [`cli/simulate/run-pcb-spice-simulation.ts`](../cli/simulate/run-pcb-spice-simulation.ts)
- [`tests/cli/simulate/pcb-channel-simulation.test.ts`](../tests/cli/simulate/pcb-channel-simulation.test.ts)
- [`@tscircuit/signal-integrity-pipeline`](https://github.com/tscircuit/signal-integrity-pipeline)
