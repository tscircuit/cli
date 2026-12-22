import type { AnyCircuitElement } from "circuit-json"
import type { AutoroutingPhaseResult } from "lib/shared/autorouter-diagnostics"
import type { CircuitJsonIssue } from "lib/shared/circuit-json-diagnostics"
import { findBusWithErrors } from "./find-bus-with-errors"
import { findPartsWithMostErrors } from "./find-parts-with-most-errors"
import { getConnectivityMapKeysWithErrors } from "./get-connectivity-map-keys-with-errors"

const BUS_LANES_USAGE =
  '<autoroutingphase autorouter="bus_lanes" />: https://docs.tscircuit.com/guides/tscircuit-essentials/routing-buses'

/**
 * Suggests one next step after autorouting fails, is skipped or leaves trace
 * errors. Returns null when there is nothing to add to the errors.
 */
export const getAutoroutingHint = ({
  circuitJson,
  errors,
  autoroutingPhaseResults,
  isAutorouterDebugEnabled,
}: {
  circuitJson: AnyCircuitElement[]
  errors: CircuitJsonIssue[]
  autoroutingPhaseResults: AutoroutingPhaseResult[]
  isAutorouterDebugEnabled?: boolean
}): string | null => {
  const didPhaseFail = autoroutingPhaseResults.some(({ didFail }) => didFail)
  const didSkipConnections = errors.some(isConnectionLimitError)
  if (autoroutingPhaseResults.length === 0 && !didSkipConnections) return null

  const didUseBusLanes = autoroutingPhaseResults.some(
    ({ autorouterName }) => autorouterName === "bus_lanes",
  )
  if (!didUseBusLanes) {
    // If every phase finished, the missing traces are the ones the board left
    // unrouted with routeRemaining={false}.
    const autoroutingErrors =
      didPhaseFail || didSkipConnections
        ? errors
        : errors.filter(({ type }) => type === "pcb_trace_error")
    const connectivityMapKeysWithErrors = getConnectivityMapKeysWithErrors(
      circuitJson,
      autoroutingErrors,
    )

    const bus = findBusWithErrors(circuitJson, connectivityMapKeysWithErrors)
    if (bus) {
      return `Routing hint: Bus ${bus.name} has routing errors. Route it first with ${BUS_LANES_USAGE}`
    }

    const parts = findPartsWithMostErrors(
      circuitJson,
      connectivityMapKeysWithErrors,
    )
    if (parts) {
      return `Routing hint: ${parts.connectionCount} connections between ${parts.names.join(" and ")} have routing errors. If they form a bus, route them first with ${BUS_LANES_USAGE}`
    }
  }

  if (!didPhaseFail || isAutorouterDebugEnabled) return null
  return "Routing hint: Rerun with --autorouter-debug to save images of the board before routing and after each phase."
}

/** Core skips more than 50 remaining connections unless routeRemaining is set. */
const isConnectionLimitError = (error: CircuitJsonIssue) =>
  error.pcb_error_id ===
  `pcb_autorouting_error_remaining_routes_${error.subcircuit_id}`
