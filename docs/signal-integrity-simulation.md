# Signal-integrity PCB channel simulation

> **Preview:** Needs a `@tscircuit/cli` release including [PR #5947](https://github.com/tscircuit/cli/pull/5947).

`tsci simulate <file>` runs `RoutedPipelineSolver` from `@tscircuit/signal-integrity-pipeline` when Circuit JSON has `simulation_pcb_transient_channel_simulation` records (internals: [`docs/ARCHITECTURE.md`](https://github.com/tscircuit/signal-integrity-pipeline/blob/main/docs/ARCHITECTURE.md)). Other files run analog `ngspice` via `@tscircuit/eecircuit-engine`; legacy `spiceEngine="pcb_spice"` triggers a migration error, other engines are rejected, and mixing both fails.

## Setup

- **Native `ngspice` on `PATH`** (PCB channels only; never auto-installed).
- **Project `tscircuit`** (TSX inputs): verified with `tscircuit@0.0.3303` (`@tscircuit/core@0.0.2409` omits aggressor fields).
- **Local IBIS file**: extract `SN74LVC1G04_IBIS/sn74lvc1g04.ibs` from TI [`scem216c.zip`](https://www.ti.com/lit/zip/scem216c) to `models/sn74lvc1g04.ibs` (model `LVC1G04_DBV`). URLs are never fetched.

Create `board.circuit.tsx`:

```tsx
import { simulation } from "tscircuit"

const refs = { pullup: "VCC", pulldown: "GND", powerClamp: "VCC", groundClamp: "GND" }
const inverterIbis = {
  ibisModelAsset: { project_relative_path: "models/sn74lvc1g04.ibs", url: "./models/sn74lvc1g04.ibs", mimetype: "text/plain" },
  ibisComponentName: "LVC1G04_DBV",
  ibisPinNameToPortLabel: { "2": "A", "3": "GND", "4": "Y", "5": "VCC" },
  ibisPinNameToModelName: { "2": "LVC1G04_IN_33", "4": "LVC1G04_OUT_33" },
  ibisPinNameToReferencePortLabels: { "2": refs, "4": refs },
}
const pins = { pin1: "NC", pin2: "A", pin3: "GND", pin4: "Y", pin5: "VCC" }

export default () => (
  <board width="40mm" height="20mm" layers={2} fabricatorPreset="jlcpcb_standard">
    <chip name="TX" manufacturerPartNumber="SN74LVC1G04DBV" footprint="sot23_5" pcbX={-15} pinLabels={pins} />
    <chip name="RX" manufacturerPartNumber="SN74LVC1G04DBV" footprint="sot23_5" pcbX={15} pinLabels={pins} />
    <simulation.ibismodel componentRef=".TX" {...inverterIbis} />
    <simulation.ibismodel componentRef=".RX" {...inverterIbis} />
    <trace from=".TX > .VCC" to="net.VCC" />
    <trace from=".TX > .GND" to="net.GND" />
    <trace from=".RX > .VCC" to="net.VCC" />
    <trace from=".RX > .GND" to="net.GND" />
    <trace from=".TX > .Y" to=".RX > .A" />
    <copperpour connectsTo="net.GND" layer="bottom" unbroken />
    <simulation.pcbtransientchannelsimulation name="DATA_TEST" bitRate="20Mbps" aggressorPattern="0">
      <simulation.pcbdriverreceiverchannel name="DATA" driverRef=".TX > .Y" receiverRef=".RX > .A" pattern="clock" />
    </simulation.pcbtransientchannelsimulation>
  </board>
)
```

`RX` shares `inverterIbis`, so `RX.Y` is an output-capable pin in scope; set `aggressorPattern="0"` (or omit pin 4 on `RX`). `aggressorDisabled` takes precedence and requires high-Z support, so push-pull `LVC1G04_OUT_33` fails. `pattern="clock"` runs 2 bits (~2.2 MiB) vs. default 127-bit `prbs7`. Name multiple simulations; differential channels pass `{ p, n }`.

## Running `tsci simulate`

```sh
tsci simulate board.circuit.tsx
```

Flags: `--output <dir>` (fresh dir, PCB channels only), `--disable-parts-engine` (module inputs). Default output: `<projectDir>/.tscircuit/simulation-<stem>-<timestamp>`, preserving uppercase and collapsing disallowed runs to `-` (e.g. `inputs/My Board.circuit.tsx` → `.tscircuit/simulation-inputs-My-Board-<timestamp>`); wrappers use their own filename.

Non-`.json`/`.json.gz` paths (case-sensitive) are imported as modules exporting a component or `circuitJson` array. `.json`/`.json.gz` holds an array or wrapper `run.json` (`{ "circuit": "./board.json.gz" }`). Plain UTF-8 `.ibs` files resolve under `baseDir` (nearest `package.json` root, or wrapper's directory—keep `run.json` at project root or put `models/` beside it).

## Output and `capture.json`

Existing output dirs fail untouched; failed runs delete new dirs. Each simulation writes `channelSimulations/<id>/capture.json`:

- Top-level: `kind` (`"completed"`), `qualification` (`"candidate-unqualified"` — completed waveform without independent convergence qualification), `timestampsSeconds`, `probes`, `waveformSha256`.
- Probes: only `name`, `sourcePortId`, `voltageLevels`.

Other artifacts: `stages.json`, `transient-channel-simulation-plan.json`; per simulation: `simulation.cir`, `evidence.json`, `copper-geometry-extraction.json`, `scope.json`, `transmission-line-rlgc.json`, `electrical-node-map.json`, `vendor-sources.json`, `native-ibis-assembly.json`, `inputs/ibis/<model-id>.ibs`, `solver/` (serial `ngspice`, `OMP_NUM_THREADS=1`, `SPICE_ASCIIRAWFILE=1`). Output copies `.ibs` files—check vendor terms before sharing.

## Migration and common errors

Legacy `pcb_spice`: switch to `<simulation.pcbtransientchannelsimulation>`, drop `PipelineModeling` (`modeling`) and `--solver-timeout-ms`, and separate analog experiments.

| Error | Fix |
|---|---|
| `Use a fresh output directory` | Remove it or pick a new path. |
| `Expected Circuit JSON records or a pipeline JSON entry with a circuit path` | Input or wrapper target is not an array (including nested wrappers). |
| `ENOENT` / `Expected a safe project-relative file path` / `File must remain inside <root>` | Missing `.ibs` under `baseDir`, bad path, or escaped symlink. |
| `Aggressors <pins> need a declared state` | Set `aggressorPattern` (or `aggressorDisabled` if high-Z). |
| `IBIS model "<name>" has no disabled state` | Push-pull lacks high-Z; use `aggressorPattern="0"`. |
| `Board <id> has no pcb_stackup` | Add `fabricatorPreset` or `pcb_stackup`. |
| `...needs explicit stackup dielectric constants.` | Set `relative_permittivity` on every dielectric layer. |
| `pcb_stackup must specify plated_hole_copper_thickness for routed vias` | Set `plated_hole_copper_thickness` on `pcb_stackup`. |
| `Signal "<name>": branched routes are not supported yet.` / `Signal "<name>" from <driver>: branched routes are not supported yet.` | Non-rail trace ≠ 2 ports, >1 `pcb_trace`, or junction; inspect routed path for junctions. |
| `<name>: require distinct named signals` / `ngspice: ...` | Use unique channel names; put `ngspice` on `PATH` or check `solver/ngspice.stderr.log`. |

## Sources

[`cli/simulate/register.ts`](../cli/simulate/register.ts) · [`load-analog-input.ts`](../cli/simulate/load-analog-input.ts) · [`run-pcb-spice-simulation.ts`](../cli/simulate/run-pcb-spice-simulation.ts) · [`@tscircuit/signal-integrity-pipeline`](https://github.com/tscircuit/signal-integrity-pipeline)
