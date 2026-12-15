import { expect, test } from "bun:test"
import { selectDielectricFrequency } from "../../../cli/simulate/select-dielectric-frequency"
import { Circuit } from "tscircuit"
import { loadPcbSettings } from "../../../cli/simulate/load-pcb-settings"

test("board stackup supplies materials without a settings file and keeps explicit zero loss", async () => {
  const circuit = new Circuit()
  circuit.add(
    <board
      width={20}
      height={20}
      layers={4}
      fabricatorPreset="jlcpcb_standard"
    />,
  )
  await circuit.renderUntilSettled()
  const records = circuit.getCircuitJson()
  // Model an imported stack with measured surfaces on the rendered laminate.
  const mask = {
    layer_type: "soldermask" as const,
    thickness: 0.01524,
    relative_permittivity: 3.8,
    dielectric_characteristics: [{ frequency_hz: 1e9, loss_tangent: 0 }],
  }
  const circuitJson = records.map((record) => {
    if (record.type !== "pcb_stackup") return record
    const layers = record.layers
      .filter((layer) => layer.layer_type !== "soldermask")
      .map((layer) => {
        if (layer.layer_type === "copper")
          return { ...layer, rms_surface_roughness: 0.0015 }
        return {
          ...layer,
          dielectric_properties_frequency_hz: 1e9,
          loss_tangent: 0.02,
        }
      })
    return { ...record, layers: [mask, ...layers, mask] }
  })
  const { stackupMaterials } = await import(
    "../../../cli/simulate/stackup-materials"
  )
  expect(() =>
    selectDielectricFrequency({
      circuit: circuitJson,
      supplied: { permittivityFrequencyHz: 500e6 },
    }),
  ).toThrow("Conflicting dielectric reference frequencies")
  const withoutFrequency = circuitJson.map((record) => {
    if (record.type !== "pcb_stackup") return record
    return {
      ...record,
      layers: record.layers.map((layer) =>
        layer.layer_type === "dielectric"
          ? { ...layer, dielectric_properties_frequency_hz: undefined }
          : layer,
      ),
    }
  })
  expect(() => stackupMaterials({ circuit: withoutFrequency })).toThrow(
    "Missing or nonuniform stackup values: permittivityFrequencyHz",
  )
  expect((await loadPcbSettings({ circuitJson })).settings).toEqual({
    ibisCorner: "typical",
    supplyImpedance: "ideal",
    materials: {
      copperConductivitySm: 58e6,
      copperRoughnessRmsUm: 1.5,
      maskThicknessMm: 0.01524,
      maskRelativePermittivity: 3.8,
      maskLossTangent: 0,
      permittivityFrequencyHz: 1e9,
      laminateLossTangent: 0.02,
    },
  })
})

test("partial material settings retain the preset conductivity and explicit bare surface", async () => {
  const circuit = new Circuit()
  circuit.add(
    <board
      width={20}
      height={20}
      layers={4}
      fabricatorPreset="jlcpcb_standard"
    />,
  )
  await circuit.renderUntilSettled()
  const { stackupMaterials } = await import(
    "../../../cli/simulate/stackup-materials"
  )
  const supplied = {
    copperRoughnessRmsUm: 0,
    permittivityFrequencyHz: 1e9,
    laminateLossTangent: 0.02,
    maskThicknessMm: 0,
  }
  expect(
    stackupMaterials({ circuit: circuit.getCircuitJson(), supplied }),
  ).toEqual({
    ...supplied,
    copperConductivitySm: 58e6,
    maskRelativePermittivity: 1,
    maskLossTangent: 0,
  })
})

test("select a common frequency without averaging or mutating the board", async () => {
  const circuit = new Circuit()
  circuit.add(
    <board
      width={20}
      height={20}
      layers={4}
      fabricatorPreset="jlcpcb_standard"
    />,
  )
  await circuit.renderUntilSettled()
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
  expect(() => selectDielectricFrequency({ circuit: input })).toThrow(
    "Multiple common dielectric frequencies",
  )
  for (const row of rows) {
    const result = selectDielectricFrequency({
      circuit: input,
      supplied: { permittivityFrequencyHz: row.frequency_hz },
    })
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

test("a four-layer JLCPCB preset supplies the mask geometry and permittivity", async () => {
  const circuit = new Circuit()
  circuit.add(
    <board
      width={20}
      height={20}
      layers={4}
      thickness="1.6mm"
      fabricatorPreset="jlcpcb_standard"
    />,
  )
  await circuit.renderUntilSettled()
  const { stackupMaterials } = await import(
    "../../../cli/simulate/stackup-materials"
  )
  const supplied = {
    copperRoughnessRmsUm: 0,
    permittivityFrequencyHz: 1e9,
    laminateLossTangent: 0.02,
    maskLossTangent: 0.025,
  }
  expect(
    stackupMaterials({ circuit: circuit.getCircuitJson(), supplied }),
  ).toEqual({
    ...supplied,
    copperConductivitySm: 58e6,
    maskThicknessMm: 0.01524,
    maskRelativePermittivity: 3.8,
  })
})
