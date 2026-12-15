import { categorizeErrorOrWarning } from "@tscircuit/circuit-json-util"
import {
  type CircuitJsonIssue,
  getIssueType,
} from "lib/shared/circuit-json-diagnostics"

export function getRoutingRecoveryHints({
  errors,
  canDumpFailedPhase,
  isPrebuiltCircuitJson,
  routingDisabled,
  ignoreRoutingDrc,
}: {
  errors: CircuitJsonIssue[]
  canDumpFailedPhase: boolean
  isPrebuiltCircuitJson: boolean
  routingDisabled?: boolean
  ignoreRoutingDrc?: boolean
}): string[] {
  if (isPrebuiltCircuitJson || routingDisabled || ignoreRoutingDrc) return []

  const types = new Set<string>()
  const missingTraceIds = new Set<string>()
  const portsWithTraceErrors = new Set<string>()
  const disconnectedPorts: string[] = []

  for (const error of errors) {
    const category = categorizeErrorOrWarning(error)
    if (category === "placement" || category === "netlist") return []

    const type = getIssueType(error)
    if (type === "pcb_preflight_routing_error") return []
    if (type === "pcb_trace_error" && !error.pcb_trace_id) continue
    types.add(type)

    if (type === "pcb_trace_missing_error" && error.source_trace_id) {
      missingTraceIds.add(error.source_trace_id)
    }
    if (type === "pcb_trace_missing_error" || type === "pcb_trace_error") {
      for (const id of error.pcb_port_ids ?? []) portsWithTraceErrors.add(id)
    }
    if (type === "pcb_port_not_connected_error") {
      disconnectedPorts.push(...(error.pcb_port_ids ?? []))
    }
  }

  const hints: string[] = []
  const phaseFailed = types.has("pcb_autorouting_error")
  const hasMissingTrace = types.has("pcb_trace_missing_error")
  const hasTraceError = types.has("pcb_trace_error")

  // A failed phase can leave every connection in it unrouted.
  if (phaseFailed && canDumpFailedPhase) {
    hints.push(
      "Rerun with --autorouter-dump-srj failed to save the failed phase's input and error.",
    )
  }
  if (!phaseFailed && hasMissingTrace) {
    hints.push(
      missingTraceIds.size > 1
        ? "Check routeRemaining. Route missing traces in smaller groups with <autoroutingphase /> or set pcbPath on individual traces."
        : "Check routeRemaining or set pcbPath on the missing <trace /> to route it by hand.",
    )
  }
  if (hasTraceError) {
    hints.push(
      "Adjust pcbPath for a manual trace. For an autorouted trace, use a later <autoroutingphase reroute /> with connection or region.",
    )
  }

  // A missing trace also reports its endpoints as disconnected.
  if (
    !phaseFailed &&
    types.has("pcb_port_not_connected_error") &&
    ((!hasMissingTrace && !hasTraceError) ||
      disconnectedPorts.some((id) => !portsWithTraceErrors.has(id)))
  ) {
    hints.push(
      "Check that the copper reaches each listed port on the correct layer.",
    )
  }
  return hints.map((hint) => `Routing hint: ${hint}`)
}
