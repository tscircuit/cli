import { categorizeErrorOrWarning } from "@tscircuit/circuit-json-util"
import {
  type CircuitJsonIssue,
  getIssueType,
} from "lib/shared/circuit-json-diagnostics"

export function getRoutingRecoveryHint({
  errors,
  canDumpFailedPhase,
}: {
  errors: CircuitJsonIssue[]
  canDumpFailedPhase: boolean
}): string | undefined {
  const types = new Set<string>()
  const missingTraceIds = new Set<string>()

  for (const error of errors) {
    const category = categorizeErrorOrWarning(error)
    if (category === "placement" || category === "netlist") return

    const type = getIssueType(error)
    if (type === "pcb_preflight_routing_error") return
    if (type === "pcb_trace_error" && !error.pcb_trace_id) continue
    if (type === "pcb_trace_missing_error" && error.source_trace_id) {
      missingTraceIds.add(error.source_trace_id)
    }
    types.add(type)
  }

  // A router exception can also leave every trace in its phase missing.
  if (types.has("pcb_autorouting_error")) {
    if (!canDumpFailedPhase) return
    return "Routing hint: Rerun with --autorouter-dump-srj failed to save the failed phase's input and error."
  }
  if (missingTraceIds.size > 1) {
    return "Routing hint: Check routeRemaining or route the missing traces in smaller groups with <autoroutingphase />."
  }
  if (types.has("pcb_trace_missing_error")) {
    return "Routing hint: Check routeRemaining or set pcbPath on the missing <trace /> to route it by hand."
  }
  if (types.has("pcb_trace_error")) {
    return "Routing hint: Adjust pcbPath for a manual trace. For an autorouted trace, use a later <autoroutingphase reroute /> with connection or region."
  }
  if (types.has("pcb_port_not_connected_error")) {
    return "Routing hint: Check that the copper reaches each listed port on the correct layer."
  }
}
