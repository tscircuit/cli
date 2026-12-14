# PCB channel simulations

Run a TSX board or saved Circuit JSON with native ngspice. Choose a fresh output directory.

```sh
tsci simulate board.tsx --output results
```

The CLI uses the typical IBIS corner and ideal supplies. Ideal supplies
exclude package supply bounce on inferred rails. Use the optional
`--pcb-settings overrides.json` for a different corner or supply model,
for example `{"ibisCorner":"minimum"}`. The pipeline API still requires
explicit choices. A complete imported stackup needs no settings file.

## Deriving materials

Use the existing board preset when it matches your fabrication order.

```tsx
<board layers={4} thickness="1.6mm" fabricatorPreset="jlcpcb_standard">
  {/* Components, routes and simulation declarations */}
</board>
```

Core derives the stack from the construction. Imported stacks take precedence.
With tscircuit/core#6219, JLCPCB 4, 6 and 8 layer NP-155F presets include
the [calculator mask](https://jlcpcb.com/help/article/user-guide-to-the-jlcpcb-impedance-calculator)
above copper (0.01524 mm, relative permittivity 3.8). The guide has no
separate values for Standard and Economy. These are planar calculator
assumptions. Two-layer and S1000-2M stacks do not inherit them.

Like [KiCad](https://docs.kicad.org/doxygen/board__stackup_8cpp_source.html#l00331),
soldermask carries thickness, relative permittivity and loss tangent.
The CLI reads the common reference frequency from laminate
`dielectric_properties_frequency_hz` or requires `permittivityFrequencyHz`
if missing. The model assumes mask values apply at that same frequency.
Check both datasheets before combining them. A settings override cannot
relabel a known laminate frequency.

The preset uses nominal annealed copper conductivity (58 MS/m at 20 °C),
not a measurement of the finished foil. It does not establish loss tangents,
frequency or roughness. Supply those in the imported stack or with
`--pcb-settings materials.json`. This synthetic example assumes smooth foil.

```json
{
  "materials": {
    "copperRoughnessRmsUm": 0,
    "permittivityFrequencyHz": 1000000000,
    "laminateLossTangent": 0.02,
    "maskLossTangent": 0.025
  }
}
```

Explicit settings override individual fields. Per-layer foil conductivity still
takes precedence in extraction. The CLI converts RMS roughness from mm to µm.
The pipeline requires a uniform profile and one dielectric reference frequency.
The structured `stackup` error lists missing or nonuniform fields. Older
exports may also need mask thickness and permittivity. Only use zero mask
thickness for bare copper. No mask record means the surface is unknown.

## Existing lossless transmission line decks

Use native ngspice with a flat SPICE transient deck. Choose a new output file.

```sh
tsci simulate independent write.cir --sample-step-seconds 5e-12 --workers 10 --output write.raw
```

The example requests a 5 ps output grid and at most ten ngspice processes.
The grid must divide the transient duration. Interpolation can miss peaks
between samples. The worker limit controls concurrency only. Without it the
pipeline uses its native queue limit. Shared loads stay together.

Add `--relax-line-breakpoints` to explicitly set REL=2 on lossless lines.
This can shift crossings. Compare against a run without the flag using
the same grid. The JSON summary records the choice and job count.
There is no automatic retry or change to routed PCB simulations.

Only the [pipeline's flat deck subset](https://github.com/tscircuit/signal-integrity-pipeline/tree/v0.1.60#parallel-execution-of-independent-transmission-lines)
is supported. Unsupported elements such as mutual inductors cause an error.
