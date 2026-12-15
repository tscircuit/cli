import type { CircuitJson } from "@tscircuit/signal-integrity-pipeline"

// Synthetic imported measurements for CLI tests only.
export function withTestMaterials(records: CircuitJson) {
  return records.map((record) => {
    if (record.type !== "pcb_stackup") return record
    return {
      ...record,
      layers: record.layers.map((layer) => {
        if (layer.layer_type === "copper")
          return { ...layer, rms_surface_roughness: 0.0015 }
        if (layer.layer_type === "soldermask")
          return {
            ...layer,
            dielectric_characteristics: [
              { frequency_hz: 1e9, loss_tangent: 0 },
            ],
          }
        return {
          ...layer,
          dielectric_properties_frequency_hz: 1e9,
          loss_tangent: 0.02,
        }
      }),
    }
  })
}
