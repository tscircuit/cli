import { cju } from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"
import type { CircuitJsonIssue } from "lib/shared/circuit-json-diagnostics"

/** Shared by all the ports and traces that should be connected to each other. */
export type ConnectivityMapKey = string

export const getConnectivityMapKeysWithErrors = (
  circuitJson: AnyCircuitElement[],
  errors: CircuitJsonIssue[],
): Set<ConnectivityMapKey> => {
  const db = cju(circuitJson)
  const pcbPortIds = new Set(errors.flatMap((error) => error.pcb_port_ids))
  const sourcePortIds = new Set(
    db.pcb_port
      .list()
      .filter((pcbPort) => pcbPortIds.has(pcbPort.pcb_port_id))
      .map((pcbPort) => pcbPort.source_port_id),
  )
  return new Set(
    db.source_port
      .list()
      .filter((sourcePort) => sourcePortIds.has(sourcePort.source_port_id))
      .map((sourcePort) => sourcePort.subcircuit_connectivity_map_key)
      .filter((connectivityMapKey) => connectivityMapKey !== undefined),
  )
}
