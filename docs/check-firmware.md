# Firmware hardware compatibility checks

Ordinary `tsci check`, `tsci check netlist` and builds refresh chip requirements from the existing datasheet API using the manufacturer part number and physical pin identities. Missing required support hardware produces an advisory warning. Warning-only checks and builds exit successfully. Gerber export follows its existing behavior and can produce an archive while warnings remain.

Chip facts belong in the shared datasheet record. Project choices remain in the board's existing `pinAttributes`. There is no separate firmware plan to maintain. The parts-engine loader imports capabilities and required hardware without selecting an active peripheral, GPIO drive mode or `firmwareControlMode` from a reusable datasheet.

For example, the curated TPS63001DRCR record requires populated input and output capacitors returning to PGND. A board with the correct manufacturer part number and pin mappings needs no manual `requiresDecouplingCapacitor` flags. Leaving out the output capacitor produces `U1.VOUT requires a populated capacitor`; adding the connected capacitor clears that warning. Recommended nominal values are recommendations, not invented hard limits. The initial data change covers TPS63001DRCR and TPS63020DSJR.

The CLI also reuses `circuit-json-to-sysconfig` to validate existing pin selections on the supported request-free TI target, **CC2340R52E0RGER**. Missing GPIO direction, incompatible peripheral selections and other errors from that converter become advisory CLI warnings. Fix the board's existing pin attributes to resolve them. AM2434's explicit-request conversion path is not automatically activated. The preflight does not execute TI's native tool or compile arbitrary firmware.

`tsci check firmware [file]` runs these checks without PCB routing. It accepts TSX or Circuit JSON. Incompatible hardware, incomplete supported TI configurations and unverified coverage are warnings. Invalid input and command execution failures still exit nonzero. It reports the number of recognized TI configurations checked.

## Metadata and coverage

The CLI uses the existing registry configuration and `TSCIRCUIT_DATASHEET_API_BASE_URL` override, including standalone asset routing. Lookups are deduplicated and bounded to eight concurrent part numbers, with the existing parts-engine deadline. Electrical check and build commands refresh requirements and remove stale firmware diagnostics before checking the current circuit. Geometry-only checks on prebuilt JSON do not fetch datasheet metadata.

An unknown part (API 404) retains legacy behavior. That does not verify its firmware compatibility. A service error, malformed response, wrong part identity, or missing/ambiguous required physical pins produces an actionable unverified warning. Imported component facts supply defaults; explicit project pin attributes retain their existing precedence. Physical mappings must also resolve the referenced return and controlled supply pins; renamed signals retain their physical references. Components marked `doNotPlace`, including legacy PCB-only population flags, do not satisfy capacitor requirements. Their internal electrical links cannot complete a capacitor return. Inactive requirements are excluded from the focused command's coverage count.

These checks cover the supplied component facts and supported pin configurations. They do not discover undocumented requirements, parse arbitrary firmware, validate physical layout, or prove complete power-up, wake or timing behavior. Generic rule coverage expands through reviewed datasheet records; target-specific pin validation expands through the existing converter.

## Explicit mode-dependent requirements

A component or a project can also declare requirements for its selected firmware mode:

```tsx
<chip name="U1" pinLabels={{ pin1: "VREF", pin2: "VSS" }}
  pinAttributes={{
    VREF: {
      requiresDecouplingCapacitor: true,
      decouplingGroundPin: "VSS",
      minDecouplingCapacitance: "0.7uF",
      maxDecouplingCapacitance: "1.15uF",
    },
    VSS: { requiresGround: true },
  }} />
```

This is an electrical subset, not a package pinout. The MSPM0G3507 datasheet §7.15 requires a VREF capacitor when its internal reference is used. Do not apply mode-dependent facts to every chip or enable every peripheral by default.

A software-controllable pin can declare `isSoftwareControl: true`. It must then choose `firmwareControlMode`:

- `firmware_controlled`: another component's output-capable GPIO, without a direct supply/ground tie.
- `firmware_shutdown`: the same connection, intentionally allowing the controller's supply to turn off. External restart is needed.
- `fixed_high` or `fixed_low`: an intentional direct supply/ground tie. These describe levels, not device polarity.
- `external`: an external controller/connector connection, without a direct supply/ground tie.

`controlledPowerPins` lists local supply pin names or physical numbers, each marked `providesPower`. This detects a controller disabling its own supply. Its controller pin must explicitly declare `isGpio` and `isOutput` or `isBidirectional`. A GPIO explicitly configured only as an input cannot drive the control pin.

A required capacitor must span the reference and its declared return. Local ground pins are used when `decouplingGroundPin` is omitted. Positive nominal capacitances in parallel are summed; min/max bounds use farads for numbers and complete scalar capacitances for strings, including scientific notation and micro units. Other units, ranges and prose are rejected.

References: [MSPM0G3507](https://www.ti.com/lit/ds/symlink/mspm0g3507.pdf), [TPS63001](https://www.ti.com/lit/ds/symlink/tps63001.pdf), [TPS63020](https://www.ti.com/lit/ds/symlink/tps63020.pdf).

## Testing the pinned PR pipeline

This branch installs the public library preview and its shared schema, props, checks and Core packages at full commit SHAs. Root overrides match the library owner's pins so a package manager cannot substitute a registry package with the same version number. The CLI bundles the pinned parts-engine and SysConfig converter previews. Replace preview URLs with published versions after the upstream changes release; existing merge guards remain enabled.

Run `bun install --frozen-lockfile`, `bun run build`, then `bun scripts/test-packed-firmware-consumer.ts`. The smoke test installs the packed CLI into a fresh project, serves reviewed metadata, and checks TSX with no requirement flags. Check and build report a warning for a missing capacitor, which clears after adding it. Both Gerber exports succeed and contain a board outline. The API PR adds a separate integration job using its actual authenticated upsert/public read routes and an immutable CLI preview.

The unedited published seveibar/pedometer v0.4.4 regression also produces warnings in ordinary checks for missing GPIO choices. The configured CC2340 fixture passes using existing pin attributes. Neither fixture is Alan's original board.
