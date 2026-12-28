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

/**
 * How many diagnostics of one type are printed in full. `tsci build` uses the
 * same cap; a board with one placement mistake can repeat a single message
 * hundreds of times, and printing all of them buries the ones that differ.
 */
const MAX_DIAGNOSTICS_PER_TYPE = 10

const formatIssueLines = (issues: CircuitJsonIssue[]): string[] => {
  const countByType = new Map<string, number>()
  const lines: string[] = []

  for (const issue of issues) {
    const issueType = getIssueType(issue)
    const count = (countByType.get(issueType) ?? 0) + 1
    countByType.set(issueType, count)
    if (count <= MAX_DIAGNOSTICS_PER_TYPE) {
      lines.push(`- ${issueType}: ${issue.message ?? ""}`)
    }
  }

  let omitted = false
  for (const [issueType, count] of countByType) {
    if (count > MAX_DIAGNOSTICS_PER_TYPE) {
      omitted = true
      lines.push(
        `… ${count - MAX_DIAGNOSTICS_PER_TYPE} more ${issueType} not shown`,
      )
    }
  }

  if (omitted) {
    lines.push("")
    lines.push("by type:")
    for (const [issueType, count] of countByType) {
      lines.push(`  ${count}  ${issueType}`)
    }
  }

  return lines
}

export function formatCircuitJsonDiagnostics({
  errors,
  warnings,
}: {
  errors: CircuitJsonIssue[]
  warnings: CircuitJsonIssue[]
}): string {
  return [
    `Errors: ${errors.length}`,
    `Warnings: ${warnings.length}`,
    ...formatIssueLines(errors),
    ...formatIssueLines(warnings),
  ].join("\n")
}
