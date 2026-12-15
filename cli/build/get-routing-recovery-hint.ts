import { categorizeErrorOrWarning } from "@tscircuit/circuit-json-util"
import {
  type CircuitJsonIssue,
  getIssueType,
} from "lib/shared/circuit-json-diagnostics"

export function getRoutingRecoveryHint({
  errors,
  hasFailedRoutingPhase,
}: {
  errors: CircuitJsonIssue[]
  hasFailedRoutingPhase: boolean
}): string | undefined {
  for (const error of errors) {
    const category = categorizeErrorOrWarning(error)
    if (category === "placement" || category === "netlist") return
  }

  const types = new Set(errors.map(getIssueType))
  if (types.has("pcb_preflight_routing_error")) return
  if (types.has("pcb_autorouting_error")) {
    // Skipped routing (e.g. a trace length limit) also reports this error.
    if (!hasFailedRoutingPhase) return
    return "Routing hint: Inspect the failed pass with --autorouter-debug. Split difficult connections into smaller <autoroutingphase /> passes and reuse any saved paths with pcbTracePaths."
  }

  if (
    types.has("pcb_trace_missing_error") ||
    types.has("pcb_port_not_connected_error")
  ) {
    return "Routing hint: Check routeRemaining. Route the missing connection in an earlier <autoroutingphase /> or set pcbPath on its <trace />."
  }

  if (
    errors.some(
      (error) =>
        getIssueType(error) === "pcb_trace_error" && error.pcb_trace_id,
    )
  ) {
    return "Routing hint: Adjust pcbPath for a manual trace. For an autorouted trace, use a later <autoroutingphase reroute /> with connection or region."
  }
}
