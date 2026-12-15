import { type Board, Diagnostic } from "@tscircuit/signal-integrity-pipeline"

type Material = keyof Board["materials"]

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
  const frequencies = laminate.map(
    (layer) => layer.dielectric_properties_frequency_hz,
  )
  const frequency = uniform(frequencies)
  const values: Partial<Record<Material, number>> = {
    copperConductivitySm: uniform(
      copper.map((layer) => layer.electrical_conductivity_s_per_m),
    ),
    copperRoughnessRmsUm:
      roughness === undefined ? undefined : roughness * 1000,
    permittivityFrequencyHz: frequency,
    laminateLossTangent: uniform(laminate.map((layer) => layer.loss_tangent)),
    maskThicknessMm: thickness,
    // No dielectric volume exists for an explicitly bare surface.
    maskRelativePermittivity: bare
      ? 1
      : uniform(masks.map((layer) => layer.relative_permittivity)),
    maskLossTangent: bare
      ? 0
      : uniform(
          masks.map(
            (layer) =>
              layer.dielectric_characteristics?.find(
                (row) => row.frequency_hz === frequency,
              )?.loss_tangent,
          ),
        ),
  }
  const fields: Record<Material | "laminatePermittivity", string> = {
    laminatePermittivity:
      "dielectric.relative_permittivity or dielectric.dielectric_characteristics[].relative_permittivity",
    copperConductivitySm: "copper.electrical_conductivity_s_per_m",
    copperRoughnessRmsUm: "copper.rms_surface_roughness",
    permittivityFrequencyHz:
      "dielectric.dielectric_properties_frequency_hz or dielectric.dielectric_characteristics[].frequency_hz",
    laminateLossTangent:
      "dielectric.loss_tangent or dielectric.dielectric_characteristics[].loss_tangent",
    maskThicknessMm: "soldermask.thickness",
    maskRelativePermittivity:
      "soldermask.relative_permittivity or soldermask.dielectric_characteristics[].relative_permittivity",
    maskLossTangent: "soldermask.dielectric_characteristics[].loss_tangent",
  }
  const missing = (Object.keys(fields) as (keyof typeof fields)[]).filter(
    (key) => {
      if (key === "laminatePermittivity")
        return laminate.some(
          (layer) => !Number.isFinite(layer.relative_permittivity),
        )
      return !Number.isFinite(values[key])
    },
  )
  if (missing.length) {
    throw new Diagnostic(
      "pipeline",
      "stackup",
      `Missing, invalid or nonuniform Circuit JSON pcb_stackup fields: ${missing.map((key) => fields[key]).join(", ")}`,
      {
        subjects: [
          { kind: "record", id: stacks[0].pcb_stackup_id },
          ...missing.map((key) => ({
            kind: "option" as const,
            id: `materials.${key}`,
          })),
        ],
        hint: 'Supply the listed fields on the corresponding pcb_stackup layers in Circuit JSON. Use <board fabricatorPreset="jlcpcb_standard" layers={4} thickness="1.6mm"> only for a matching construction. The preset alone does not specify roughness or losses. Set soldermask thickness to zero only for bare copper.',
      },
    )
  }
  return values as Board["materials"]
}
