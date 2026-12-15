# PCB channel simulations

Run a TSX board or saved Circuit JSON with native ngspice. Choose a fresh output directory.

```sh
tsci simulate board.tsx --output results
```

The CLI uses the typical IBIS corner and ideal supplies. Ideal supplies
exclude package supply bounce on inferred rails. PCB materials come exclusively from
the Circuit JSON `pcb_stackup`. Use the pipeline API for other corners or
supply models.

## Deriving materials

Use the existing board preset when it matches your fabrication order.

```tsx
<board layers={4} thickness="1.6mm" fabricatorPreset="jlcpcb_standard">
  {/* Components, routes and simulation declarations */}
</board>
```

Core derives the stack from the construction. Imported stacks take precedence.
With Core 0.0.2533 or later, JLCPCB 4, 6 and 8 layer NP-155F presets include
the [calculator mask](https://jlcpcb.com/help/article/user-guide-to-the-jlcpcb-impedance-calculator)
above copper (0.01524 mm, relative permittivity 3.8). The guide has no
separate values for Standard and Economy. These are planar calculator
assumptions. Two-layer and S1000-2M stacks do not inherit them.

Laminate and soldermask layers can supply measured values in
`dielectric_characteristics` (circuit-json#1106).
This follows the [ODB++ stackup](https://odbplusplus.com/wp-content/uploads/sites/2/2021/02/odb_spec_user.pdf#page=342)
grouping of frequency, dielectric constant and loss tangent under
`Dielectric/Properties/Property`. Circuit JSON uses hertz for every row.
A synthetic example for one layer follows.

```json
{
  "dielectric_characteristics": [
    { "frequency_hz": 100000000, "relative_permittivity": 4.3, "loss_tangent": 0.01 },
    { "frequency_hz": 1000000000, "relative_permittivity": 4.1, "loss_tangent": 0.02 }
  ]
}
```

The solver takes one reference frequency per run. The pipeline selects a unique
exact match across tables and single-frequency laminate layers. If several
match, keep just the desired common frequency in the exported tables. If none match,
provide compatible data. No averaging, interpolation or nearest-row selection.
A table takes precedence over a scalar frequency on the same layer. A partial
row can use scalar values declared at the same frequency or nominal values
without a specified frequency. Confirm those nominal values apply at the
selected frequency. The pipeline never borrows from another row.

The preset supplies nominal annealed copper conductivity (58 MS/m at 20 °C).
It does not specify foil roughness, reference frequency or losses. Complete
the exported `pcb_stackup.layers` with data for your construction before running
`tsci simulate board.circuit.json --output results`.

| Layer type | Required Circuit JSON fields |
| --- | --- |
| `copper` | `electrical_conductivity_s_per_m` and `rms_surface_roughness` in mm |
| `dielectric` | `relative_permittivity`, `loss_tangent` and `dielectric_properties_frequency_hz`, or a matching table row |
| `soldermask` | `thickness` in mm, `relative_permittivity` and a `dielectric_characteristics` row with `frequency_hz` and `loss_tangent`. The row can also specify permittivity. |

Declare zero soldermask thickness only for bare copper. An absent mask is
unknown. The pipeline converts foil roughness from mm to µm. It requires uniform
foil and mask properties and laminate loss, but laminate permittivity can
vary by layer. A structured `stackup` error identifies missing or conflicting
data before the CLI creates the output directory.
