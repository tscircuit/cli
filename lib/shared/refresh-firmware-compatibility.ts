import { getUnpopulatedSourceComponentIds } from "@tscircuit/circuit-json-util"
import { checkFirmwareCompatibility } from "@tscircuit/checks"
import { validateCircuitPinConfiguration } from "circuit-json-to-sysconfig"
import {
  source_pin_attributes,
  source_firmware_compatibility_warning,
  type AnyCircuitElement,
} from "circuit-json"
import { enrichCircuitDatasheetRequirements } from "./enrich-circuit-datasheet-requirements"

/** Refresh current component facts and reuse the existing TI pin validator; replace stale advisory findings with the current results. */
export async function refreshFirmwareCompatibility(
  circuitJson: AnyCircuitElement[],
): Promise<AnyCircuitElement[]> {
  const unpopulatedSourceComponentIds =
    getUnpopulatedSourceComponentIds(circuitJson)
  const sourceCircuit = circuitJson
    .filter((elm) => elm.type !== "source_firmware_compatibility_warning")
    .map((elm) =>
      elm.type === "source_port"
        ? { ...elm, ...source_pin_attributes.parse(elm) }
        : elm.type === "source_component" &&
            unpopulatedSourceComponentIds.has(elm.source_component_id)
          ? { ...elm, do_not_place: true }
          : elm,
    )
  const enriched = await enrichCircuitDatasheetRequirements(sourceCircuit)
  const pinWarnings = validateCircuitPinConfiguration(enriched).map(
    (diagnostic) =>
      source_firmware_compatibility_warning.parse({
        type: "source_firmware_compatibility_warning",
        rule: "configuration_incomplete",
        message: diagnostic.message,
        source_component_ids: [diagnostic.sourceComponentId],
        source_port_ids: [],
      }),
  )
  return [...enriched, ...checkFirmwareCompatibility(enriched), ...pinWarnings]
}
