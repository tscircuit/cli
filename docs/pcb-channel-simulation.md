# PCB channel simulations

Run a routed TSX board or its saved Circuit JSON with a local ngspice installation.

```sh
tsci simulate board.tsx --pcb-settings board-physics.json --output results
```

Choose a fresh output directory. The settings file is JSON, resolved from the
working directory. Pipeline v0.1.60 requires the material properties, IBIS
corner and supply model. The CLI does not assume these values for older boards.

This example is for a synthetic bare board with ideal supplies. Replace the
numbers with fabrication and material data before interpreting a waveform.

```json
{
  "ibisCorner": "typical",
  "supplyImpedance": "ideal",
  "materials": {
    "copperConductivitySm": 58000000,
    "copperRoughnessRmsUm": 0,
    "permittivityFrequencyHz": 1000000000,
    "laminateLossTangent": 0.02,
    "maskThicknessMm": 0,
    "maskRelativePermittivity": 1,
    "maskLossTangent": 0
  }
}
```

Zero roughness means smooth foil. Zero mask thickness disables the mask.
Ideal inferred supplies exclude supply bounce. See the
[pipeline input definitions](https://github.com/tscircuit/signal-integrity-pipeline/tree/v0.1.60#required-physical-inputs)
for units and optional accuracy controls. Circuit records, model sources and
experiments come from the board. Settings cannot replace them. Pipeline
diagnostics are JSON on stderr with a domain, code and explanatory text.
