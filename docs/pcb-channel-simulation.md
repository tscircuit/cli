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
