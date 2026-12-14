import { expect, test } from "bun:test"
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
    loss_tangent: 0,
    dielectric_properties_frequency_hz: 1e9,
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
  expect(await loadPcbSettings({ circuitJson })).toEqual({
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
