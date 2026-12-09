import { type CircuitJsonIssue, getIssueType } from "./circuit-json-diagnostics"
import {
  MAX_ISSUES_LOGGED_PER_TYPE,
  getIssueTypeCountLines,
} from "./collapse-repeated-issues"

type WarningArea = "parts_and_source" | "schematic" | "pcb" | "other"

/** Headings of the summary, in the order they are printed. */
const WARNING_AREA_HEADINGS: Record<WarningArea, string> = {
  parts_and_source: "Parts and source",
  schematic: "Schematic",
  pcb: "PCB",
  other: "Other",
}

const getWarningArea = (warning: CircuitJsonIssue): WarningArea => {
  const warningType = getIssueType(warning)
  if (warningType.startsWith("source_")) return "parts_and_source"
  if (warningType.startsWith("supplier_")) return "parts_and_source"
  if (warningType.startsWith("schematic_")) return "schematic"
  if (warningType.startsWith("pcb_")) return "pcb"
  return "other"
}

/**
 * The warning summary printed after a build's warnings: the total, then one
 * block per area with a count per warning type. A type with more warnings than
 * were logged says how many were left out. The schematic block ends with the
 * command that analyzes the schematic placement of the circuit.json just built.
 */
export function getWarningSummaryLines(
  warnings: CircuitJsonIssue[],
  {
    circuitJsonPath,
    maxLoggedPerType = MAX_ISSUES_LOGGED_PER_TYPE,
  }: { circuitJsonPath: string; maxLoggedPerType?: number },
): string[] {
  if (warnings.length === 0) return []

  const warningsByArea = new Map<WarningArea, CircuitJsonIssue[]>()
  for (const warning of warnings) {
    const area = getWarningArea(warning)
    const warningsInArea = warningsByArea.get(area) ?? []
    warningsInArea.push(warning)
    warningsByArea.set(area, warningsInArea)
  }

  const lines = [`${warnings.length} warning(s):`]
  for (const area of Object.keys(WARNING_AREA_HEADINGS) as WarningArea[]) {
    const warningsInArea = warningsByArea.get(area)
    if (!warningsInArea) continue

    lines.push(`${WARNING_AREA_HEADINGS[area]} (${warningsInArea.length})`)
    lines.push(...getIssueTypeCountLines(warningsInArea, { maxLoggedPerType }))
    if (area === "schematic") {
      lines.push(
        `  All placement findings with suggested fixes: tsci check schematic-placement ${circuitJsonPath}`,
      )
    }
  }

  return lines
}
