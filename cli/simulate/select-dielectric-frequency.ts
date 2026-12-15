import { type Board, Diagnostic } from "@tscircuit/signal-integrity-pipeline"

export function selectDielectricFrequency(
  circuit: Board["circuitJson"],
): Board["circuitJson"] {
  return circuit.map((record) => {
    if (record.type !== "pcb_stackup") return record
    const { layers } = record
    let common: number[] | undefined
    for (const layer of layers) {
      if (layer.layer_type === "copper") continue
      if (layer.layer_type === "soldermask" && layer.thickness === 0) continue
      const rows = layer.dielectric_characteristics
      let frequencies: number[]
      if (rows !== undefined) {
        if (
          !Array.isArray(rows) ||
          rows.some(
            (row) =>
              !row ||
              !Number.isFinite(row.frequency_hz) ||
              row.frequency_hz <= 0 ||
              (row.relative_permittivity === undefined &&
                row.loss_tangent === undefined),
          )
        )
          throw new Diagnostic(
            "pipeline",
            "stackup",
            "Invalid dielectric frequency row",
          )
        frequencies = rows.map((row) => row.frequency_hz)
        if (new Set(frequencies).size !== frequencies.length)
          throw new Diagnostic(
            "pipeline",
            "stackup",
            "Duplicate dielectric frequency",
          )
      } else if (
        layer.layer_type === "dielectric" &&
        layer.dielectric_properties_frequency_hz !== undefined
      ) {
        frequencies = [layer.dielectric_properties_frequency_hz]
      } else continue
      common = common?.filter((hz) => frequencies.includes(hz)) ?? frequencies
    }
    if (!common) return record
    if (common.length !== 1)
      throw new Diagnostic(
        "pipeline",
        "stackup",
        common.length
          ? "Multiple common dielectric frequencies (Hz): " + common.join(", ")
          : "Conflicting dielectric reference frequencies (Hz)",
        {
          subjects: [{ kind: "record", id: record.pcb_stackup_id }],
          hint: "Provide one common frequency_hz in pcb_stackup layer dielectric_characteristics. Match dielectric_properties_frequency_hz on single-frequency laminate layers.",
        },
      )
    const frequency = common[0]
    return {
      ...record,
      layers: layers.map((layer) => {
        if (layer.layer_type === "copper") return layer
        const row = layer.dielectric_characteristics?.find(
          (item) => item.frequency_hz === frequency,
        )
        if (!row) return layer
        const selected = {
          ...layer,
          relative_permittivity:
            row.relative_permittivity ?? layer.relative_permittivity,
        }
        if (layer.layer_type === "dielectric") {
          const dielectric = { ...selected, loss_tangent: row.loss_tangent }
          if (
            layer.dielectric_properties_frequency_hz !== undefined &&
            layer.dielectric_properties_frequency_hz !== frequency
          ) {
            dielectric.relative_permittivity = row.relative_permittivity
          } else {
            dielectric.loss_tangent = row.loss_tangent ?? layer.loss_tangent
          }
          return {
            ...dielectric,
            dielectric_properties_frequency_hz: frequency,
          }
        }
        return selected
      }),
    }
  })
}
