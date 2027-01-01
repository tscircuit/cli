import {
  type PlacementIssue,
  analyzeAllPlacements,
  analyzeComponentPlacement,
} from "@tscircuit/circuit-json-placement-analysis"
import {
  type DrcCategory,
  categorizeErrorOrWarning,
} from "@tscircuit/circuit-json-util"
import type { PlatformConfig } from "@tscircuit/props"
import type { AnyCircuitElement } from "circuit-json"
import type { Command } from "commander"
import {
  type CircuitJsonIssue,
  analyzeCircuitJson,
} from "lib/shared/circuit-json-diagnostics"
import { getCircuitJsonForCheck, resolveCheckInputFilePath } from "../shared"

type CircuitJsonRecord = Record<string, unknown>

const normalizeCategory = (category: string): DrcCategory =>
  category === "netlist" ||
  category === "pin_specification" ||
  category === "placement" ||
  category === "routing"
    ? category
    : "unknown"

const isPlacementDiagnostic = (issue: CircuitJsonIssue) =>
  normalizeCategory(categorizeErrorOrWarning(issue)) === "placement"

const getIssueType = (issue: CircuitJsonIssue) =>
  issue.error_type ?? issue.warning_type ?? issue.type ?? "unknown_issue"

const getComponentScope = (
  circuitJson: AnyCircuitElement[],
  refdes: string,
) => {
  const sourceComponentIds = new Set<string>()
  const pcbComponentIds = new Set<string>()

  for (const item of circuitJson) {
    const record = item as CircuitJsonRecord
    if (
      record.type === "source_component" &&
      record.name === refdes &&
      typeof record.source_component_id === "string"
    ) {
      sourceComponentIds.add(record.source_component_id)
    }
  }

  for (const item of circuitJson) {
    const record = item as CircuitJsonRecord
    if (
      record.type === "pcb_component" &&
      typeof record.source_component_id === "string" &&
      sourceComponentIds.has(record.source_component_id) &&
      typeof record.pcb_component_id === "string"
    ) {
      pcbComponentIds.add(record.pcb_component_id)
    }
  }

  // Match pin references like R1.pin1 without picking up R10 or XR1.
  const escapedRefdes = refdes.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const refdesPattern = new RegExp("(?:^|\\W)" + escapedRefdes + "(?!\\w)")
  return { sourceComponentIds, pcbComponentIds, refdesPattern }
}

const isIssueRelatedToRefdes = (
  issue: CircuitJsonIssue,
  refdes: string,
  scope: ReturnType<typeof getComponentScope>,
) => {
  if (
    typeof issue.source_component_id === "string" &&
    scope.sourceComponentIds.has(issue.source_component_id)
  ) {
    return true
  }

  if (
    typeof issue.pcb_component_id === "string" &&
    scope.pcbComponentIds.has(issue.pcb_component_id)
  ) {
    return true
  }

  if (
    typeof issue.component_name === "string" &&
    issue.component_name === refdes
  ) {
    return true
  }

  if (typeof issue.name === "string" && issue.name === refdes) {
    return true
  }

  return (
    typeof issue.message === "string" && scope.refdesPattern.test(issue.message)
  )
}

const getPlacementDiagnostics = (
  circuitJson: AnyCircuitElement[],
  refdes?: string,
) => {
  const diagnostics = analyzeCircuitJson(circuitJson)
  let errors = diagnostics.errors.filter(isPlacementDiagnostic)
  let warnings = diagnostics.warnings.filter(isPlacementDiagnostic)

  if (refdes) {
    const scope = getComponentScope(circuitJson, refdes)
    errors = errors.filter((issue) =>
      isIssueRelatedToRefdes(issue, refdes, scope),
    )
    warnings = warnings.filter((issue) =>
      isIssueRelatedToRefdes(issue, refdes, scope),
    )
  }

  return { errors, warnings }
}

const formatPlacementDiagnostics = ({
  errors,
  warnings,
}: ReturnType<typeof getPlacementDiagnostics>) => {
  const lines = [
    "placement drc:",
    `Errors: ${errors.length}`,
    `Warnings: ${warnings.length}`,
  ]

  if (errors.length > 0) {
    lines.push(
      ...errors.map(
        (issue) => `- ${getIssueType(issue)}: ${issue.message ?? ""}`,
      ),
    )
  }

  if (warnings.length > 0) {
    lines.push(
      ...warnings.map(
        (issue) => `- ${getIssueType(issue)}: ${issue.message ?? ""}`,
      ),
    )
  }

  return lines.join("\n")
}

const isPlacementAnalysisIssueRelatedToRefdes = (
  issue: PlacementIssue,
  refdes: string,
) => issue.componentA === refdes || issue.componentB === refdes

export const getCheckPlacementResult = async (
  file?: string,
  refdes?: string,
) => {
  const resolvedInputFilePath = await resolveCheckInputFilePath(file)
  const circuitJson = (await getCircuitJsonForCheck({
    filePath: resolvedInputFilePath,
    platformConfig: {
      pcbDisabled: false,
      routingDisabled: true,
    } satisfies PlatformConfig,
    allowPrebuiltCircuitJson: true,
  })) as AnyCircuitElement[]

  const placementAnalysis = analyzeAllPlacements(circuitJson)
  const analysisReport = refdes
    ? analyzeComponentPlacement(circuitJson, refdes).getString()
    : placementAnalysis.getString()
  const placementAnalysisIssues = refdes
    ? placementAnalysis
        .getIssues()
        .filter((issue) =>
          isPlacementAnalysisIssueRelatedToRefdes(issue, refdes),
        )
    : placementAnalysis.getIssues()
  const placementDiagnostics = getPlacementDiagnostics(circuitJson, refdes)

  return {
    output: `${analysisReport.trimEnd()}\n\n${formatPlacementDiagnostics(
      placementDiagnostics,
    )}`,
    hasErrors:
      placementDiagnostics.errors.length > 0 ||
      placementAnalysisIssues.length > 0,
  }
}

export const checkPlacement = async (file?: string, refdes?: string) =>
  (await getCheckPlacementResult(file, refdes)).output

export const registerCheckPlacement = (program: Command) => {
  program.commands
    .find((c) => c.name() === "check")!
    .command("placement")
    .description("Partially build and validate the placement")
    .argument("[file]", "Path to the entry file")
    .argument("[refdes]", "Optional refdes to scope the check")
    .action(async (file?: string, refdes?: string) => {
      try {
        const { output, hasErrors } = await getCheckPlacementResult(
          file,
          refdes,
        )
        console.log(output)
        if (hasErrors) process.exitCode = 1
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error))
        process.exit(1)
      }
    })
}
