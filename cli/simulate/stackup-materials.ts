import { type Board, Diagnostic } from "@tscircuit/signal-integrity-pipeline"

type Material = keyof Board["materials"]
type MaskData = {
  loss_tangent?: number
}

function uniform(values: (number | undefined)[]): number | undefined {
  if (values.length === 0 || !values.every((value) => value === values[0]))
    return
  return values[0]
}

export function stackupMaterials({
  circuit,
  supplied = {},
}: {
  circuit: Board["circuitJson"]
  supplied?: Partial<Board["materials"]>
}): Board["materials"] {
  if (!supplied || typeof supplied !== "object" || Array.isArray(supplied))
    throw new Diagnostic("pipeline", "stackup", "Expected a materials object")
  const stacks = circuit.filter((record) => record.type === "pcb_stackup")
  if (stacks.length !== 1)
    throw new Diagnostic(
      "pipeline",
      "stackup",
      "Expected one pcb_stackup for PCB simulation",
      {
        hint: 'Use one <board fabricatorPreset="jlcpcb_standard" ...> or import one matching board stackup.',
      },
    )
  const layers = stacks[0].layers
  const copper = layers.filter((layer) => layer.layer_type === "copper")
  const laminate = layers.filter((layer) => layer.layer_type === "dielectric")
  const masks = layers.filter((layer) => layer.layer_type === "soldermask")
  const thickness =
    supplied.maskThicknessMm ?? uniform(masks.map((layer) => layer.thickness))
  const bare = thickness === 0
  const roughness = uniform(copper.map((layer) => layer.rms_surface_roughness))
  const frequencies = laminate.map(
    (layer) => layer.dielectric_properties_frequency_hz,
  )
  const values: Partial<Record<Material, number>> = {
    copperConductivitySm: uniform(
      copper.map((layer) => layer.electrical_conductivity_s_per_m),
    ),
    copperRoughnessRmsUm:
      roughness === undefined ? undefined : roughness * 1000,
    permittivityFrequencyHz: uniform(frequencies),
    laminateLossTangent: uniform(laminate.map((layer) => layer.loss_tangent)),
    maskThicknessMm: thickness,
    // No dielectric volume exists for an explicitly bare surface.
    maskRelativePermittivity: bare
      ? 1
      : uniform(masks.map((layer) => layer.relative_permittivity)),
    maskLossTangent: bare
      ? 0
      : uniform(masks.map((layer) => (layer as MaskData).loss_tangent)),
  }
  for (const [field, value] of Object.entries(supplied)) {
    if (!Object.hasOwn(values, field) || !Number.isFinite(value))
      throw new Diagnostic(
        "pipeline",
        "stackup",
        `Unknown or invalid material: ${field}`,
      )
    values[field as Material] = value
  }
  const declared = new Set(frequencies.filter((hz) => hz !== undefined))
  if (supplied.permittivityFrequencyHz !== undefined)
    declared.add(supplied.permittivityFrequencyHz)
  if (declared.size > 1)
    throw new Diagnostic(
      "pipeline",
      "stackup",
      `Conflicting dielectric reference frequencies (Hz): ${[...declared].join(", ")}`,
      {
        subjects: [{ kind: "option", id: "materials.permittivityFrequencyHz" }],
        hint: "Use relative permittivity and loss tangent from the same datasheet frequency for every laminate and soldermask layer. Changing the frequency alone cannot convert the values.",
      },
    )
  const missing = Object.keys(values).filter(
    (key) => values[key as Material] === undefined,
  )
  if (missing.length) {
    throw new Diagnostic(
      "pipeline",
      "stackup",
      `Missing or nonuniform stackup values: ${missing.join(", ")}`,
      {
        subjects: missing.map((key) => ({
          kind: "option",
          id: `materials.${key}`,
        })),
        hint: `Use <board fabricatorPreset="jlcpcb_standard" layers={4} thickness="1.6mm"> only for a matching construction. Supply missing materials in pcb_stackup or --pcb-settings under materials (${missing.join(", ")}). Use maskThicknessMm: 0 only for bare copper. Mixed values cannot be averaged.`,
      },
    )
  }
  return values as Board["materials"]
}
