import { cju } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement, SourceBus } from "circuit-json"
import type { ConnectivityMapKey } from "./get-connectivity-map-keys-with-errors"

/** Finds a named <bus /> that includes any of the connections with errors. */
export const findBusWithErrors = (
  circuitJson: AnyCircuitElement[],
  connectivityMapKeysWithErrors: Set<ConnectivityMapKey>,
): SourceBus | undefined => {
  const db = cju(circuitJson)
  return db.source_bus.list().find((sourceBus) => {
    // A <differentialpair /> is also stored as a source_bus.
    if (!sourceBus.name || sourceBus.differential_pair) return false
    return sourceBus.source_trace_ids.some((sourceTraceId) => {
      const sourceTrace = db.source_trace.get(sourceTraceId)
      const connectivityMapKey = sourceTrace?.subcircuit_connectivity_map_key
      return (
        connectivityMapKey &&
        connectivityMapKeysWithErrors.has(connectivityMapKey)
      )
    })
  })
}
