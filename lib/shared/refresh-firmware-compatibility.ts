import { checkSourceDecouplingCapacitors } from "@tscircuit/checks"
import { validateCircuitPinConfiguration } from "circuit-json-to-sysconfig"
import {
  source_firmware_compatibility_warning,
  type AnyCircuitElement,
} from "circuit-json"
import { enrichCircuitDatasheetRequirements } from "./enrich-circuit-datasheet-requirements"

/** Recheck existing component facts and supported TI pin choices, replacing stale advisory findings. */
export async function refreshFirmwareCompatibility(
  circuitJson: AnyCircuitElement[],
): Promise<AnyCircuitElement[]> {
  const currentCircuit = circuitJson.filter(
    (finding) => finding.type !== "source_firmware_compatibility_warning",
  )
  const enriched = await enrichCircuitDatasheetRequirements(currentCircuit)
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
  return [
    ...enriched,
    ...checkSourceDecouplingCapacitors(enriched),
    ...pinWarnings,
  ]
}
