import type { PlatformConfig } from "@tscircuit/props"
import type { AnyCircuitElement } from "circuit-json"
import { populatePartOrientationMetadata } from "circuit-json-to-pnp-csv"

// Match the polarity hints used by core's PartOrientationAnalysis. Numeric
// pin 1 can refer to opposite terminals on two diode footprints.
function getPin1(circuit: AnyCircuitElement[], sourceId?: string) {
  for (const port of circuit) {
    if (port.type !== "source_port") continue
    if (sourceId && port.source_component_id !== sourceId) continue
    const hints = [port.name, ...(port.port_hints ?? [])].map((hint) =>
      hint.toLowerCase().replace(/[^a-z0-9+-]/g, ""),
    )
    if (port.pin_number !== 1 && !hints.includes("pin1")) continue
    const anode = hints.some((h) =>
      ["a", "anode", "pos", "positive", "+"].includes(h),
    )
    const cathode = hints.some((h) =>
      ["k", "c", "cathode", "neg", "negative", "-"].includes(h),
    )
    return {
      id: port.source_port_id,
      polarity: anode === cathode ? undefined : anode ? "anode" : "cathode",
    }
  }
}

export async function prepareJlcpcbPlacement(
  circuit: AnyCircuitElement[],
  config?: PlatformConfig,
) {
  const fitted = new Set(
    circuit.flatMap((e) =>
      e.type === "pcb_component" && !e.do_not_place
        ? [e.source_component_id]
        : [],
    ),
  )
  const diodes = circuit.flatMap((part) => {
    if (
      part.type !== "source_component" ||
      !fitted.has(part.source_component_id)
    )
      return []
    if (part.ftype !== "simple_led" && part.ftype !== "simple_diode") return []
    const sku = part.supplier_part_numbers?.jlcpcb?.[0]
    const pin = getPin1(circuit, part.source_component_id)
    return sku && pin ? [{ name: part.name, sku, pin }] : []
  })

  // Core can report a pin conflict alongside valid geometric metadata.
  for (const e of circuit) {
    if (
      e.type === "source_component_misconfigured_error" &&
      diodes.some(({ pin }) => e.source_port_ids?.includes(pin.id))
    ) {
      throw new Error(e.message)
    }
  }

  const options = { ...config, supplier: "jlcpcb" as const }
  const fetchPart = config?.partsEngine?.fetchPartCircuitJson?.bind(
    config.partsEngine,
  )
  if (!diodes.length || !fetchPart)
    return populatePartOrientationMetadata(circuit, options)

  // Check saved JSON during the same lookup that recovers the missing location.
  return populatePartOrientationMetadata(circuit, {
    ...options,
    partsEngine: {
      async fetchPartCircuitJson(params) {
        const cad = await fetchPart(params)
        if (!cad) return
        for (const { name, sku, pin } of diodes) {
          if (sku !== params.supplierPartNumber) continue
          const supplier = getPin1(cad)?.polarity
          if (pin.polarity && supplier && pin.polarity !== supplier) {
            throw new Error(
              `${name} uses the ${pin.polarity} for pin 1 and the supplier uses the ${supplier}. Check pinLabels before export.`,
            )
          }
        }
        return cad
      },
    },
  })
}
