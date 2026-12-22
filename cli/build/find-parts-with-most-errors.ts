import { cju } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"
import type { ConnectivityMapKey } from "./get-connectivity-map-keys-with-errors"

/** Smaller groups, such as I2C or UART, gain little from being routed as a bus. */
const MIN_CONNECTION_COUNT = 4

type PartPairKey = string
type PartPair = { names: string[]; connectionCount: number }

/**
 * Finds the two parts with the most errors on the connections between them.
 * A connection that reaches any other port, such as GND, is not counted.
 */
export const findPartsWithMostErrors = (
  circuitJson: AnyCircuitElement[],
  connectivityMapKeysWithErrors: Set<ConnectivityMapKey>,
): PartPair | undefined => {
  const db = cju(circuitJson)
  const sourcePorts = db.source_port.list()
  const partPairs = new Map<PartPairKey, PartPair>()

  for (const connectivityMapKey of connectivityMapKeysWithErrors) {
    const connectedPorts = sourcePorts.filter(
      (port) => port.subcircuit_connectivity_map_key === connectivityMapKey,
    )
    const partIds = connectedPorts.map((port) => port.source_component_id)
    const parts = db.source_component
      .list()
      .filter((part) => partIds.includes(part.source_component_id))
    if (connectedPorts.length !== 2 || parts.length !== 2) continue

    const partPairKey = parts.map((part) => part.source_component_id).join()
    const connectionCount = partPairs.get(partPairKey)?.connectionCount ?? 0
    partPairs.set(partPairKey, {
      names: parts.map((part) => part.name),
      connectionCount: connectionCount + 1,
    })
  }

  const [partPair] = [...partPairs.values()].sort(
    (a, b) => b.connectionCount - a.connectionCount,
  )
  if (!partPair || partPair.connectionCount < MIN_CONNECTION_COUNT) {
    return undefined
  }
  return partPair
}
