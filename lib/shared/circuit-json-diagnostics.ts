import {
  collapseRepeatedIssues,
  getIssueTypeCountLines,
} from "./collapse-repeated-issues"

export type CircuitJsonIssue = {
  type?: string
  error_type?: string
  warning_type?: string
  message?: string
} & Record<string, any>

export const getIssueType = (issue: CircuitJsonIssue): string =>
  issue.warning_type ?? issue.error_type ?? issue.type ?? "unknown_issue"

export function analyzeCircuitJson(circuitJson: any[]): {
  errors: CircuitJsonIssue[]
  warnings: CircuitJsonIssue[]
} {
  const errors: CircuitJsonIssue[] = []
  const warnings: CircuitJsonIssue[] = []

  for (const item of circuitJson) {
    if (!item || typeof item !== "object") continue

    const t = item.type
    const hasErrorType = typeof item.error_type === "string"
    const hasWarningType = typeof item.warning_type === "string"
    const isTypedError = typeof t === "string" && t.endsWith("_error")
    const isTypedWarning = typeof t === "string" && t.endsWith("_warning")

    if (hasWarningType || isTypedWarning) {
      warnings.push(item as CircuitJsonIssue)
      continue
    }

    if (hasErrorType || isTypedError) {
      errors.push(item as CircuitJsonIssue)
    }
  }

  return { errors, warnings }
}

export function formatCircuitJsonDiagnostics({
  errors,
  warnings,
  all = false,
  maxPerType,
}: {
  errors: CircuitJsonIssue[]
  warnings: CircuitJsonIssue[]
  all?: boolean
  maxPerType?: number
}): string {
  const lines = [`Errors: ${errors.length}`, `Warnings: ${warnings.length}`]
  const allIssues = [...errors, ...warnings]

  if (all) {
    for (const issue of allIssues) {
      lines.push(`- ${getIssueType(issue)}: ${issue.message ?? ""}`)
    }
    return lines.join("\n")
  }

  const collapseOptions = maxPerType === undefined ? undefined : { maxPerType }
  const collapsedErrors = collapseRepeatedIssues(errors, collapseOptions)
  for (const issue of collapsedErrors.issuesToLog) {
    lines.push(`- ${getIssueType(issue)}: ${issue.message ?? ""}`)
  }
  lines.push(...collapsedErrors.omittedLines)

  const collapsedWarnings = collapseRepeatedIssues(warnings, collapseOptions)
  for (const issue of collapsedWarnings.issuesToLog) {
    lines.push(`- ${getIssueType(issue)}: ${issue.message ?? ""}`)
  }
  lines.push(...collapsedWarnings.omittedLines)

  if (
    collapsedErrors.omittedLines.length > 0 ||
    collapsedWarnings.omittedLines.length > 0
  ) {
    lines.push("Diagnostic counts by type (pass --all to show all):")
    lines.push(...getIssueTypeCountLines(allIssues))
  }

  return lines.join("\n")
}
