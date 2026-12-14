import {
  findSourcePortByPinReference,
  getReadableCircuitName,
} from "@tscircuit/circuit-json-util"
import { getReadableDatasheetPinName } from "./get-readable-datasheet-pin-name"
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

type ManufacturerPartNumber = string
interface DatasheetChip extends SourceSimpleChip {
  manufacturer_part_number: ManufacturerPartNumber
}

/** Refresh chip facts for legacy TSX, cached builds and prebuilt JSON, using the existing parts-engine boundary.
 * Exact MPN/pin reconciliation preserves geometry and project choices. Requirements cannot be weakened.
 */
export async function enrichCircuitDatasheetRequirements(
  circuitJson: AnyCircuitElement[],
): Promise<AnyCircuitElement[]> {
  const chips = circuitJson.filter(
    (chip): chip is DatasheetChip =>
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
  const chipsByManufacturerPartNumber = new Map<
    ManufacturerPartNumber,
    DatasheetChip[]
  >()
  for (const chip of chips) {
    const matchingChips =
      chipsByManufacturerPartNumber.get(chip.manufacturer_part_number) ?? []
    matchingChips.push(chip)
    chipsByManufacturerPartNumber.set(
      chip.manufacturer_part_number,
      matchingChips,
    )
  }
  const partNumbers = [...chipsByManufacturerPartNumber.keys()]
  let enriched = circuitJson
  for (let offset = 0; offset < partNumbers.length; offset += 8) {
    const batch = partNumbers.slice(offset, offset + 8)
    const responses = await Promise.allSettled(
      batch.map((manufacturerPartNumber) => load({ manufacturerPartNumber })),
    )
    for (const [position, response] of responses.entries()) {
      for (const chip of chipsByManufacturerPartNumber.get(batch[position]!) ??
        []) {
        if (response.status === "fulfilled" && !response.value) continue
        const chipName = getReadableCircuitName({
          name: chip.name,
          id: chip.source_component_id,
          fallback: "unnamed chip",
        })
        const partNumber = getReadableCircuitName({
          name: chip.manufacturer_part_number,
          id: chip.source_component_id,
          fallback: "unknown part",
        })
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
          const datasheetPorts = response.value!.circuitJson.filter(
            (pin) => pin.type === "source_port",
          )
          const requiredPins = datasheetPorts.filter(
            (pin) =>
              pin.requires_decoupling_capacitor ||
              pin.is_software_control ||
              pin.controlled_power_pins?.length ||
              pin.min_decoupling_capacitance !== undefined ||
              pin.max_decoupling_capacitance !== undefined,
          )
          const requiredPinIds = new Set(
            requiredPins.map((pin) => pin.source_port_id),
          )
          const unresolvedReferences: string[] = []
          for (const pin of requiredPins) {
            for (const pinReference of [
              ...(pin.decoupling_ground_pin ? [pin.decoupling_ground_pin] : []),
              ...(pin.controlled_power_pins ?? []),
            ]) {
              const referencedPort = findSourcePortByPinReference(
                datasheetPorts,
                pinReference,
              )
              if (referencedPort)
                requiredPinIds.add(referencedPort.source_port_id)
              else
                unresolvedReferences.push(
                  getReadableCircuitName({
                    name: pinReference,
                    id: "",
                    fallback: "unnamed pin",
                  }),
                )
            }
          }
          const requiredPinsMissing = [
            ...datasheetPorts
              .filter(
                (pin) =>
                  requiredPinIds.has(pin.source_port_id) &&
                  unmatched.has(pin.source_port_id),
              )
              .map(getReadableDatasheetPinName),
            ...unresolvedReferences,
          ]
          if (requiredPinsMissing.length) {
            enriched = [
              ...enriched,
              source_firmware_compatibility_error.parse({
                type: "source_firmware_compatibility_error",
                rule: "configuration_incomplete",
                source_component_ids: [chip.source_component_id],
                source_port_ids: [],
                message: `${chipName} (${partNumber}): required datasheet pins are missing or ambiguous: ${requiredPinsMissing.join(", ")}. Add or correct these physical pin mappings, then retry. Firmware hardware compatibility remains unverified.`,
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
              message: `${chipName} (${partNumber}): datasheet requirements could not be loaded or matched. Check the datasheet service and physical pin identities, then retry. Firmware hardware compatibility remains unverified.`,
            }),
          ]
        }
      }
    }
  }
  return enriched
}
