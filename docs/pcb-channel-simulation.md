# PCB channel simulations

Run a TSX board or saved Circuit JSON with native ngspice. Choose a fresh output directory.

```sh
tsci simulate board.tsx --output results
```

The CLI uses the typical IBIS corner and ideal supplies. Ideal supplies
exclude package supply bounce on inferred rails. Use the optional
`--pcb-settings overrides.json` for a different corner or supply model,
for example `{"ibisCorner":"minimum"}`. The pipeline API still requires
explicit choices. A complete `materials` override replaces the stackup
material input to the pipeline. Declared per-layer copper conductivities
still take precedence for foil.

## Declaring materials

With a renderer that supports `pcbStackupMaterials`, put the missing
properties on the board. This example uses synthetic losses and smooth foil.
Use fabrication data for your own board.

```tsx
<board
  layers={4}
  thickness="1.6mm"
  fabricatorPreset="jlcpcb_standard"
  pcbStackupMaterials={{
    copperRoughnessRmsUm: 0,
    permittivityFrequencyHz: "1GHz",
    laminateLossTangent: 0.02,
    maskLossTangent: 0.025,
  }}
>
  {/* Components, routes and simulation declarations */}
</board>
```

The preset supplies copper conductivity (58,000,000 S/m) and the
[JLCPCB calculator](https://jlcpcb.com/help/article/user-guide-to-the-jlcpcb-impedance-calculator)
mask over copper (0.01524 mm, relative permittivity 3.8). The planar
model omits the thicker mask between traces. You can override these
with `copperConductivitySm`, `maskThicknessMm` and `maskRelativePermittivity`.
Set `maskThicknessMm: 0` only for bare copper. In that case air and zero
loss describe the absent mask. An unknown thickness is different from zero.

The CLI reads one `pcb_stackup`. It converts RMS roughness from mm to µm,
and requires a shared loss tangent per material and one reference frequency
for the laminate and mask. Missing or conflicting declarations produce a
JSON diagnostic on stderr with code `stackup`, affected fields and a TSX hint.
Older renderers may discard the prop. Regenerate saved boards with a
compatible renderer before using them. See [the pipeline inputs](https://github.com/tscircuit/signal-integrity-pipeline/tree/v0.1.60#required-physical-inputs).
