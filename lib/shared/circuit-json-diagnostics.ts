import {
  collapseRepeatedIssues,
  getIssueType,
  getIssueTypeCountLines,
} from "./collapse-repeated-issues"

export { getIssueType }

export type CircuitJsonIssue = {
  type?: string
  error_type?: string
  warning_type?: string
  message?: string
} & Record<string, any>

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

export function formatCircuitJsonDiagnostics(
  {
    errors,
    warnings,
  }: {
    errors: CircuitJsonIssue[]
    warnings: CircuitJsonIssue[]
  },
  { all = false }: { all?: boolean } = {},
): string {
  const lines = [`Errors: ${errors.length}`, `Warnings: ${warnings.length}`]
  const issues = [...errors, ...warnings]
  const { issuesToLog, omittedLines } = all
    ? { issuesToLog: issues, omittedLines: [] }
    : collapseRepeatedIssues(issues)

  for (const issue of issuesToLog) {
    lines.push(`- ${getIssueType(issue)}: ${issue.message ?? ""}`)
  }

  if (omittedLines.length > 0) {
    lines.push(
      ...omittedLines,
      "",
      "Diagnostic counts:",
      ...getIssueTypeCountLines(issues),
    )
    lines.push("Use --all to show every diagnostic.")
  }

  return lines.join("\n")
}
