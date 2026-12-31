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
  formatCircuitJsonDiagnostics,
} from "lib/shared/circuit-json-diagnostics"
import { getCircuitJsonForCheck, resolveCheckInputFilePath } from "../shared"

export const MAX_FLAGGED_COMPONENT_ISSUES = 5

export type CheckPlacementOptions = {
  all?: boolean
}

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

const getScopedComponentIds = (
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

  return { sourceComponentIds, pcbComponentIds }
}

const isIssueRelatedToRefdes = (
  issue: CircuitJsonIssue,
  refdes: string,
  scopedIds: ReturnType<typeof getScopedComponentIds>,
) => {
  if (
    typeof issue.source_component_id === "string" &&
    scopedIds.sourceComponentIds.has(issue.source_component_id)
  ) {
    return true
  }

  if (
    typeof issue.pcb_component_id === "string" &&
    scopedIds.pcbComponentIds.has(issue.pcb_component_id)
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

  return typeof issue.message === "string" && issue.message.includes(refdes)
}

const getPlacementDiagnostics = (
  circuitJson: AnyCircuitElement[],
  refdes?: string,
) => {
  const diagnostics = analyzeCircuitJson(circuitJson)
  let errors = diagnostics.errors.filter(isPlacementDiagnostic)
  let warnings = diagnostics.warnings.filter(isPlacementDiagnostic)

  if (refdes) {
    const scopedIds = getScopedComponentIds(circuitJson, refdes)
    errors = errors.filter((issue) =>
      isIssueRelatedToRefdes(issue, refdes, scopedIds),
    )
    warnings = warnings.filter((issue) =>
      isIssueRelatedToRefdes(issue, refdes, scopedIds),
    )
  }

  return { errors, warnings }
}

export const capFlaggedComponentIssues = (
  reportText: string,
  maxIssuesPerComponent = MAX_FLAGGED_COMPONENT_ISSUES,
): string => {
  const lines = reportText.split("\n")
  const out: string[] = []
  let inFlaggedComponents = false
  let inComponentIssues = false
  let currentComponentIssueCount = 0

  const flushOmittedIssues = () => {
    if (currentComponentIssueCount > maxIssuesPerComponent) {
      out.push(`  … ${currentComponentIssueCount - maxIssuesPerComponent} more`)
    }
    currentComponentIssueCount = 0
  }

  for (const line of lines) {
    if (!inFlaggedComponents) {
      out.push(line)
      if (line === "flagged components:") {
        inFlaggedComponents = true
      }
      continue
    }

    if (inComponentIssues && line.startsWith("  - ")) {
      currentComponentIssueCount += 1
      if (currentComponentIssueCount <= maxIssuesPerComponent) {
        out.push(line)
      }
      continue
    }

    if (inComponentIssues) {
      flushOmittedIssues()
      inComponentIssues = false
    }

    out.push(line)
    if (line === "  issues:") {
      inComponentIssues = true
      currentComponentIssueCount = 0
    }
  }

  if (inComponentIssues) {
    flushOmittedIssues()
  }

  return out.join("\n")
}

const formatPlacementDiagnostics = (
  { errors, warnings }: ReturnType<typeof getPlacementDiagnostics>,
  options: CheckPlacementOptions = {},
) =>
  `placement drc:\n${formatCircuitJsonDiagnostics({
    errors,
    warnings,
    all: options.all,
  })}`

const isPlacementAnalysisIssueRelatedToRefdes = (
  issue: PlacementIssue,
  refdes: string,
) => issue.componentA === refdes || issue.componentB === refdes

export const getCheckPlacementResult = async (
  file?: string,
  refdes?: string,
  options: CheckPlacementOptions = {},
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
  const rawAnalysisReport = refdes
    ? analyzeComponentPlacement(circuitJson, refdes).getString()
    : placementAnalysis.getString()
  const analysisReport =
    refdes || options.all
      ? rawAnalysisReport
      : capFlaggedComponentIssues(rawAnalysisReport)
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
      options,
    )}`,
    hasErrors:
      placementDiagnostics.errors.length > 0 ||
      placementAnalysisIssues.length > 0,
  }
}

export const checkPlacement = async (
  file?: string,
  refdes?: string,
  options: CheckPlacementOptions = {},
) => (await getCheckPlacementResult(file, refdes, options)).output

export const registerCheckPlacement = (program: Command) => {
  program.commands
    .find((c) => c.name() === "check")!
    .command("placement")
    .description("Partially build and validate the placement")
    .argument("[file]", "Path to the entry file")
    .argument("[refdes]", "Optional refdes to scope the check")
    .option("--all", "Print all diagnostics without capping")
    .action(
      async (
        file?: string,
        refdes?: string,
        options: CheckPlacementOptions = {},
        command?: Command,
      ) => {
        try {
          const all = Boolean(options.all || command?.parent?.opts().all)
          const { output, hasErrors } = await getCheckPlacementResult(
            file,
            refdes,
            { ...options, all },
          )
          console.log(output)
          if (hasErrors) process.exitCode = 1
        } catch (error) {
          console.error(error instanceof Error ? error.message : String(error))
          process.exit(1)
        }
      },
    )
}
