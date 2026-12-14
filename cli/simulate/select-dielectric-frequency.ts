import { type Board, Diagnostic } from "@tscircuit/signal-integrity-pipeline"

// circuit-json#1106. The pinned solver consumes one frequency per run.
type Characteristic = {
  frequency_hz: number
  relative_permittivity?: number
  loss_tangent?: number
}
type Layer = Extract<
  Board["circuitJson"][number],
  { type: "pcb_stackup" }
>["layers"][number] & {
  dielectric_characteristics_by_frequency?: Characteristic[]
}

export function selectDielectricFrequency({
  circuit,
  supplied,
}: {
  circuit: Board["circuitJson"]
  supplied?: Partial<Board["materials"]>
}): Board["circuitJson"] {
  return circuit.map((record) => {
    if (record.type !== "pcb_stackup") return record
    const layers: Layer[] = record.layers
    let common =
      supplied?.permittivityFrequencyHz === undefined
        ? undefined
        : [supplied.permittivityFrequencyHz]
    for (const layer of layers) {
      if (layer.layer_type === "copper") continue
      if (
        layer.layer_type === "soldermask" &&
        (supplied?.maskThicknessMm ?? layer.thickness) === 0
      )
        continue
      const rows = layer.dielectric_characteristics_by_frequency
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
          subjects: [
            { kind: "option", id: "materials.permittivityFrequencyHz" },
          ],
          hint: "Select an exact materials.permittivityFrequencyHz shared by every characterized layer. No interpolation is performed.",
        },
      )
    const frequency = common[0]
    return {
      ...record,
      layers: layers.map((layer) => {
        const row = layer.dielectric_characteristics_by_frequency?.find(
          (item) => item.frequency_hz === frequency,
        )
        if (!row || layer.layer_type === "copper") return layer
        const selected = {
          ...layer,
          relative_permittivity:
            row.relative_permittivity ?? layer.relative_permittivity,
          loss_tangent: row.loss_tangent,
        }
        if (layer.layer_type === "dielectric") {
          if (
            layer.dielectric_properties_frequency_hz !== undefined &&
            layer.dielectric_properties_frequency_hz !== frequency
          ) {
            selected.relative_permittivity = row.relative_permittivity
          } else {
            selected.loss_tangent = row.loss_tangent ?? layer.loss_tangent
          }
          return { ...selected, dielectric_properties_frequency_hz: frequency }
        }
        return selected
      }),
    }
  })
}
