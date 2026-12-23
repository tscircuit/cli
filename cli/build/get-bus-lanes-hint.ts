import {
  type CircuitJsonUtilObjects,
  cjuIndexed,
} from "@tscircuit/circuit-json-util"
import type { AnyCircuitElement } from "circuit-json"
import type { CircuitJsonIssue } from "lib/shared/circuit-json-diagnostics"

/** One or two conflicts are more likely a pair of signals than a bus. */
const MIN_CONFLICT_COUNT = 3

type PartNames = string

/** Suggests Bus Lanes when traces between the same two parts are in conflict. */
export const getBusLanesHint = (
  circuitJson: AnyCircuitElement[],
  errors: CircuitJsonIssue[],
): string | null => {
  const db = cjuIndexed(circuitJson, { indexConfig: { byId: true } })
  const conflictCounts = new Map<PartNames, number>()

  for (const error of errors) {
    // A conflict between two traces lists the ports at both ends of each one.
    if (error.type !== "pcb_trace_error") continue
    if (error.pcb_port_ids?.length !== 4) continue

    const names = new Set<string | undefined>()
    for (const pcbPortId of error.pcb_port_ids) {
      names.add(getPartName(db, pcbPortId))
    }
    if (names.size !== 2 || names.has(undefined)) continue

    const partNames = [...names].sort().join(" and ")
    const conflictCount = (conflictCounts.get(partNames) ?? 0) + 1
    if (conflictCount === MIN_CONFLICT_COUNT) {
      return `Routing hint: Traces between ${partNames} overlap or are too close. If they form a bus, try routing them first with autorouter="bus_lanes": https://docs.tscircuit.com/guides/tscircuit-essentials/routing-buses`
    }
    conflictCounts.set(partNames, conflictCount)
  }

  return null
}

/** Returns undefined for a port that belongs to a group instead of a part. */
const getPartName = (
  db: CircuitJsonUtilObjects,
  pcbPortId: string,
): string | undefined => {
  const pcbPort = db.pcb_port.get(pcbPortId)
  if (!pcbPort) return undefined
  const partId = db.source_port.get(pcbPort.source_port_id)?.source_component_id
  if (!partId) return undefined
  return db.source_component.get(partId)?.name
}
