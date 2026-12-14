# Firmware hardware compatibility checks

`tsci check firmware [file]` validates declared requirements against electrical source connections without PCB routing. It accepts TSX or Circuit JSON and exits 1 for incompatible hardware or when no firmware requirements have been declared. An empty declaration is not a verified design.

The same rules run in normal netlist checks and builds. Gerber export refuses unresolved firmware compatibility errors. JSON and drawing exports remain available for diagnosis.

Declare the requirements of the selected firmware/peripheral mode in chip `pinAttributes`, or distribute these facts with an imported component:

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

This is an electrical subset, not a package pinout. The MSPM0G3507 datasheet §7.15 requires a VREF capacitor when its internal reference is used. These are mode-dependent requirements; do not apply them to every ADC or enable every peripheral by default.

A software-controllable enable pin can declare `isSoftwareControl: true`. It must then choose `firmwareControlMode`:

- `firmware_controlled`: connected to another component's output-capable GPIO, with no direct supply/ground tie.
- `firmware_shutdown`: the same connection, but intentionally permits switching off the controller supply. It makes no claim that firmware can restart the board; an external restart is needed.
- `fixed_high` or `fixed_low`: an intentional direct supply/ground tie. These describe electrical levels, not device polarity.
- `external`: an external controller/connector connection, without a direct supply/ground tie.

`controlledPowerPins` lists local supply pin names or physical numbers, each marked `providesPower`. The checks use them to detect a controller disabling its own supply. A TPS63031 EN entry might be `{ isSoftwareControl: true, firmwareControlMode: "firmware_controlled", controlledPowerPins: ["VOUT"] }`. Its controller pin must explicitly declare `isGpio` and `isOutput` or `isBidirectional`.

A required capacitor must actually span the reference and its declared return. Local ground pins are used when `decouplingGroundPin` is omitted. Positive nominal capacitances in parallel are summed; min/max bounds use farads for numbers and SI units for strings. Components marked `doNotPlace` cannot satisfy a requirement.

Requirements are optional for legacy circuits. No control mode, capacitor, or electrical limit is silently selected. These checks validate the supplied declarations; they do not parse arbitrary firmware code, infer undocumented chip behavior, validate timing, or prove that a power-up/wake circuit works. Missing requirements are reported as unverified by the focused command. Source-only checks cannot validate physical routing.

References: [MSPM0G3507](https://www.ti.com/lit/ds/symlink/mspm0g3507.pdf), [TPS63031](https://www.ti.com/lit/ds/symlink/tps63031.pdf).

## Testing the pinned PR pipeline

This branch installs the public library preview and its shared schema, props, checks, and Core packages at full commit SHAs. Temporary root overrides match the library owner's exact pins so a package manager cannot substitute a registry package with the same version number. These become normal published versions after the upstream changes release.

Run `bun install --frozen-lockfile`, `bun run build`, then `bun scripts/test-packed-firmware-consumer.ts`. The smoke test packs the CLI, installs it into a fresh project with the same immutable pins, and verifies a missing capacitor fails checks, builds, and Gerber export. It then adds the capacitor and verifies all three succeed. No local repository links are used.
