import {
  createDatasheetInformationLoader,
  reconcileDatasheetCircuitJson,
} from "@tscircuit/parts-engine"
import {
  source_firmware_compatibility_error,
  type AnyCircuitElement,
  type SourceSimpleChip,
} from "circuit-json"
import { getRegistryApiUrl } from "lib/cli-config"
import { getPartsEngineBaseUrl } from "./parts-engine-base-urls"
import { getPlatformFetch } from "./get-platform-fetch"

/** Refresh chip facts for legacy TSX, cached builds and prebuilt JSON, using the existing parts-engine boundary.
 * Exact MPN/pin reconciliation preserves geometry and project choices. Requirements cannot be weakened.
 */
export async function enrichCircuitDatasheetRequirements(
  circuitJson: AnyCircuitElement[],
): Promise<AnyCircuitElement[]> {
  const chips = circuitJson.filter(
    (chip): chip is SourceSimpleChip =>
      chip.type === "source_component" &&
      chip.ftype === "simple_chip" &&
      !chip.do_not_place &&
      !!chip.manufacturer_part_number,
  )
  const load = createDatasheetInformationLoader({
    datasheetApiBaseUrl: getPartsEngineBaseUrl(
      "datasheet-api",
      getRegistryApiUrl(),
    ),
    platformFetch: getPlatformFetch(),
  })
  const partNumbers = [
    ...new Set(
      chips.flatMap((chip) =>
        chip.manufacturer_part_number ? [chip.manufacturer_part_number] : [],
      ),
    ),
  ]
  let enriched = circuitJson
  for (let offset = 0; offset < partNumbers.length; offset += 8) {
    const batch = partNumbers.slice(offset, offset + 8)
    const responses = await Promise.allSettled(
      batch.map((manufacturerPartNumber) => load({ manufacturerPartNumber })),
    )
    for (const [position, response] of responses.entries()) {
      for (const chip of chips.filter(
        (chip) => chip.manufacturer_part_number === batch[position],
      )) {
        if (response.status === "fulfilled" && !response.value) continue
        try {
          if (response.status === "rejected") throw response.reason
          const reconciliation = reconcileDatasheetCircuitJson({
            circuitJson: enriched,
            datasheetCircuitJson: response.value!.circuitJson,
            sourceComponentId: chip.source_component_id,
            attributePriority: "existing",
          })
          const unmatched = new Set(
            reconciliation.unmatchedDatasheetSourcePortIds,
          )
          const requiredPinsMissing = response.value!.circuitJson.flatMap(
            (pin) =>
              pin.type === "source_port" &&
              unmatched.has(pin.source_port_id) &&
              (pin.requires_decoupling_capacitor ||
                pin.is_software_control ||
                pin.min_decoupling_capacitance !== undefined ||
                pin.max_decoupling_capacitance !== undefined)
                ? [
                    `${pin.port_hints?.find((hint) => hint !== pin.name && hint !== String(pin.pin_number)) ?? pin.name} (pin ${pin.pin_number})`,
                  ]
                : [],
          )
          if (requiredPinsMissing.length) {
            enriched = [
              ...enriched,
              source_firmware_compatibility_error.parse({
                type: "source_firmware_compatibility_error",
                rule: "configuration_incomplete",
                source_component_ids: [chip.source_component_id],
                source_port_ids: [],
                message: `${chip.name || "Unnamed chip"} (${chip.manufacturer_part_number}): required datasheet pins are missing or ambiguous: ${requiredPinsMissing.join(", ")}. Add or correct these physical pin mappings, then retry. Firmware hardware compatibility remains unverified.`,
              }),
            ]
            continue
          }
          enriched = reconciliation.circuitJson
        } catch {
          enriched = [
            ...enriched,
            source_firmware_compatibility_error.parse({
              type: "source_firmware_compatibility_error",
              rule: "configuration_incomplete",
              source_component_ids: [chip.source_component_id],
              source_port_ids: [],
              message: `${chip.name || "Unnamed chip"} (${chip.manufacturer_part_number}): datasheet requirements could not be loaded or matched. Check the datasheet service and physical pin identities, then retry. Firmware hardware compatibility remains unverified.`,
            }),
          ]
        }
      }
    }
  }
  return enriched
}
