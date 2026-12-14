import { checkFirmwareCompatibility } from "@tscircuit/checks"
import { source_pin_attributes, type AnyCircuitElement } from "circuit-json"

/** Rerun against current source facts, including imported/prebuilt artifacts.
 * Old firmware findings are replaced, never trusted as a cached approval.
 */
export function refreshFirmwareCompatibility(
  circuitJson: AnyCircuitElement[],
): AnyCircuitElement[] {
  const sourceCircuit = circuitJson
    .filter((elm) => elm.type !== "source_firmware_compatibility_error")
    .map((elm) =>
      elm.type === "source_port"
        ? { ...elm, ...source_pin_attributes.parse(elm) }
        : elm,
    )
  return [...sourceCircuit, ...checkFirmwareCompatibility(sourceCircuit)]
}
