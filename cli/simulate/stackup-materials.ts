import { type Board, Diagnostic } from "@tscircuit/signal-integrity-pipeline"

type Material = keyof Board["materials"]
type Layer = Extract<
  Board["circuitJson"][number],
  { type: "pcb_stackup" }
>["layers"][number]
type DielectricData = {
  loss_tangent?: number
  dielectric_properties_frequency_hz?: number
}

function uniform(values: (number | undefined)[]): number | undefined {
  if (values.length === 0 || !values.every((value) => value === values[0]))
    return
  return values[0]
}

export function stackupMaterials(
  circuit: Board["circuitJson"],
): Board["materials"] {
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
  const thickness = uniform(masks.map((layer) => layer.thickness))
  const bare = thickness === 0
  const roughness = uniform(copper.map((layer) => layer.rms_surface_roughness))
  const properties: (Layer & DielectricData)[] = [...laminate]
  if (!bare) properties.push(...masks)
  const values: Partial<Record<Material, number>> = {
    copperConductivitySm: uniform(
      copper.map((layer) => layer.electrical_conductivity_s_per_m),
    ),
    copperRoughnessRmsUm:
      roughness === undefined ? undefined : roughness * 1000,
    permittivityFrequencyHz: uniform(
      properties.map((layer) => layer.dielectric_properties_frequency_hz),
    ),
    laminateLossTangent: uniform(laminate.map((layer) => layer.loss_tangent)),
    maskThicknessMm: thickness,
    // No dielectric volume exists for an explicitly bare surface.
    maskRelativePermittivity: bare
      ? 1
      : uniform(masks.map((layer) => layer.relative_permittivity)),
    maskLossTangent: bare
      ? 0
      : uniform(masks.map((layer) => (layer as DielectricData).loss_tangent)),
  }
  const missing = Object.keys(values).filter(
    (key) => values[key as Material] === undefined,
  )
  if (missing.length) {
    const fields = missing.map((key) => `${key}: ${key}`).join(", ")
    throw new Diagnostic(
      "pipeline",
      "stackup",
      `Missing or nonuniform stackup values: ${missing.join(", ")}`,
      {
        subjects: missing.map((key) => ({
          kind: "option",
          id: `materials.${key}`,
        })),
        hint: `Set <board pcbStackupMaterials={{ ${fields} }} /> with board-specific values and regenerate Circuit JSON. JLC presets supply conductivity and mask geometry when rendered with stackup material support. Use maskThicknessMm: 0 only for bare copper. Mixed values cannot be averaged.`,
      },
    )
  }
  return values as Board["materials"]
}
