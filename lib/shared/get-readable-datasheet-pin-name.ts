import { getReadableCircuitName } from "@tscircuit/circuit-json-util"
import type { SourcePort } from "circuit-json"

/** Datasheet source ports carry a physical name plus optional signal aliases. */
export function getReadableDatasheetPinName(port: SourcePort): string {
  const physicalPin =
    port.pin_number === undefined
      ? getReadableCircuitName({
          name: port.name,
          id: port.source_port_id,
          fallback: "unnamed pin",
        })
      : `pin ${port.pin_number}`
  const signal = port.port_hints?.find(
    (hint) =>
      hint !== port.name &&
      hint !== String(port.pin_number) &&
      `pin${hint}` !== port.name,
  )
  const signalName = getReadableCircuitName({
    name: signal,
    id: port.source_port_id,
    fallback: physicalPin,
  })
  return signalName === physicalPin
    ? physicalPin
    : `${signalName} (${physicalPin})`
}
