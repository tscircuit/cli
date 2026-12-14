import { checkFirmwareCompatibility } from "@tscircuit/checks"
import { validateCircuitPinConfiguration } from "circuit-json-to-sysconfig"
import {
  source_pin_attributes,
  source_firmware_compatibility_error,
  type AnyCircuitElement,
} from "circuit-json"
import { enrichCircuitDatasheetRequirements } from "./enrich-circuit-datasheet-requirements"

/** Refresh current component facts and reuse the existing TI pin validator; stale findings never approve an artifact. */
export async function refreshFirmwareCompatibility(
  circuitJson: AnyCircuitElement[],
): Promise<AnyCircuitElement[]> {
  const sourceCircuit = circuitJson
    .filter((elm) => elm.type !== "source_firmware_compatibility_error")
    .map((elm) =>
      elm.type === "source_port"
        ? { ...elm, ...source_pin_attributes.parse(elm) }
        : elm,
    )
  const enriched = await enrichCircuitDatasheetRequirements(sourceCircuit)
  const pinErrors = validateCircuitPinConfiguration(enriched).map(
    (diagnostic) =>
      source_firmware_compatibility_error.parse({
        type: "source_firmware_compatibility_error",
        rule: "configuration_incomplete",
        message: diagnostic.message,
        source_component_ids: [diagnostic.sourceComponentId],
        source_port_ids: [],
      }),
  )
  return [...enriched, ...checkFirmwareCompatibility(enriched), ...pinErrors]
}
