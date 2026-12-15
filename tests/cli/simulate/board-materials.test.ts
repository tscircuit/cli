import { withTestMaterials } from "./with-test-materials"
import { expect, test } from "bun:test"
import { selectDielectricFrequency } from "../../../cli/simulate/select-dielectric-frequency"
import { getPresetBoard } from "./get-preset-board"
import { stackupMaterials } from "../../../cli/simulate/stackup-materials"

test("preset mask and conductivity combine with declared roughness, frequency and zero loss", async () => {
  const circuit = await getPresetBoard()
  const input = withTestMaterials(circuit.getCircuitJson())
  expect(stackupMaterials(selectDielectricFrequency(input))).toEqual({
    copperConductivitySm: 58e6,
    copperRoughnessRmsUm: 1.5,
    maskThicknessMm: 0.01524,
    maskRelativePermittivity: 3.8,
    maskLossTangent: 0,
    permittivityFrequencyHz: 1e9,
    laminateLossTangent: 0.02,
  })
  const bare = input.map((record) =>
    record.type !== "pcb_stackup"
      ? record
      : {
          ...record,
          layers: record.layers.map((layer) =>
            layer.layer_type === "soldermask"
              ? {
                  ...layer,
                  thickness: 0,
                  dielectric_characteristics: undefined,
                }
              : layer,
          ),
        },
  )
  expect(stackupMaterials(selectDielectricFrequency(bare))).toMatchObject({
    maskThicknessMm: 0,
    maskRelativePermittivity: 1,
    maskLossTangent: 0,
  })
})

test("select a common frequency without averaging or mutating the board", async () => {
  const circuit = await getPresetBoard()
  const rows = [
    { frequency_hz: 1e8, relative_permittivity: 4.3, loss_tangent: 0.01 },
    { frequency_hz: 1e9, relative_permittivity: 4.1, loss_tangent: 0.02 },
  ]
  const input = circuit.getCircuitJson().map((record) => {
    if (record.type !== "pcb_stackup") return record
    return {
      ...record,
      layers: record.layers.map((layer) =>
        layer.layer_type === "dielectric"
          ? { ...layer, dielectric_characteristics: rows }
          : layer,
      ),
    }
  })
  const original = JSON.stringify(input)
  expect(() => selectDielectricFrequency(input)).toThrow(
    "Multiple common dielectric frequencies",
  )
  const withMask = (frequency_hz: number) =>
    input.map((record) =>
      record.type !== "pcb_stackup"
        ? record
        : {
            ...record,
            layers: record.layers.map((layer) =>
              layer.layer_type === "soldermask"
                ? {
                    ...layer,
                    dielectric_characteristics: [
                      { frequency_hz, loss_tangent: 0 },
                    ],
                  }
                : layer,
            ),
          },
    )
  expect(() => selectDielectricFrequency(withMask(500e6))).toThrow(
    "Conflicting dielectric reference frequencies",
  )
  for (const row of rows) {
    const result = selectDielectricFrequency(withMask(row.frequency_hz))
    const layer = result
      .find((record) => record.type === "pcb_stackup")
      ?.layers.find((layer) => layer.layer_type === "dielectric")
    expect(layer).toMatchObject({
      relative_permittivity: row.relative_permittivity,
      loss_tangent: row.loss_tangent,
      dielectric_properties_frequency_hz: row.frequency_hz,
    })
  }
  expect(JSON.stringify(input)).toBe(original)
})
