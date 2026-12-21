import { convertCircuitJsonToReadableNetlist } from "circuit-json-to-readable-netlist"
import {
  categorizeErrorOrWarning,
  type DrcCategory,
} from "@tscircuit/circuit-json-util"
import type { PlatformConfig } from "@tscircuit/props"
import { runAllNetlistChecks } from "@tscircuit/checks"
import type { Command } from "commander"
import { getCircuitJsonForCheck, resolveCheckInputFilePath } from "../shared"
import { isCircuitJsonFile } from "lib/shared/is-circuit-json-file"
import {
  analyzeCircuitJson,
  type CircuitJsonIssue,
} from "lib/shared/circuit-json-diagnostics"

const normalizeCategory = (category: string): DrcCategory =>
  category === "netlist" ||
  category === "pin_specification" ||
  category === "placement" ||
  category === "routing"
    ? category
    : "unknown"

const isNetlistDiagnostic = (issue: CircuitJsonIssue) =>
  issue.type === "source_power_inrush_warning" ||
  normalizeCategory(categorizeErrorOrWarning(issue)) === "netlist"

const getNetlistReport = async (file?: string) => {
  const filePath = await resolveCheckInputFilePath(file)
  const typedCircuitJson = await getCircuitJsonForCheck({
    filePath,
    allowPrebuiltCircuitJson: true,
    platformConfig: {
      pcbDisabled: true,
      routingDisabled: true,
      placementDrcChecksDisabled: true,
    } satisfies PlatformConfig,
  })
  const issues: CircuitJsonIssue[] = [...typedCircuitJson]
  // Previously exported circuit JSON predates these diagnostics. Reuse the
  // standard netlist pass without replaying unrelated or already saved issues.
  const isInrush = (issue: CircuitJsonIssue) =>
    issue.type === "source_power_inrush_warning" ||
    issue.type === "source_power_inrush_hint"
  if (isCircuitJsonFile(filePath) && !issues.some(isInrush)) {
    const computed = await runAllNetlistChecks(typedCircuitJson)
    issues.push(...computed.filter(isInrush))
  }
  const hints = issues.filter((e) => e.type === "source_power_inrush_hint")
  const diagnostics = analyzeCircuitJson(issues)
  const netlistErrors = diagnostics.errors.filter(isNetlistDiagnostic)
  const netlistWarnings = diagnostics.warnings.filter(isNetlistDiagnostic)
  const readableNetlist = convertCircuitJsonToReadableNetlist(typedCircuitJson)

  const diagnosticsLines = [
    `Errors: ${netlistErrors.length}`,
    `Warnings: ${netlistWarnings.length}`,
  ]

  if (hints.length) diagnosticsLines.push(`Hints: ${hints.length}`)

  if (netlistErrors.length > 0) {
    diagnosticsLines.push(
      ...netlistErrors.map((err) => `- ${err.type}: ${err.message ?? ""}`),
    )
  }

  if (netlistWarnings.length > 0) {
    diagnosticsLines.push(
      ...netlistWarnings.map((warning) => {
        const issueType =
          warning.warning_type ?? warning.error_type ?? warning.type
        return `- ${issueType}: ${warning.message ?? ""}`
      }),
    )
  }

  for (const hint of hints)
    diagnosticsLines.push(`- ${hint.type}: ${hint.message ?? ""}`)
  return {
    output: `${diagnosticsLines.join("\n")}\n\nReadable Netlist:\n${readableNetlist}`,
    hasInrushWarning: netlistWarnings.some(
      (w) => w.type === "source_power_inrush_warning",
    ),
  }
}

export const checkNetlist = async (file?: string) =>
  (await getNetlistReport(file)).output

export const registerCheckNetlist = (program: Command) => {
  program.commands
    .find((c) => c.name() === "check")!
    .command("netlist")
    .description("Partially build and validate the netlist")
    .argument("[file]", "Entry file or prebuilt Circuit JSON")
    .option("--strict-inrush", "Exit with status 1 on a startup budget warning")
    .action(
      async (file: string | undefined, options: { strictInrush?: boolean }) => {
        try {
          const report = await getNetlistReport(file)
          console.log(report.output)
          if (options.strictInrush && report.hasInrushWarning)
            process.exitCode = 1
        } catch (error) {
          console.error(error instanceof Error ? error.message : String(error))
          process.exit(1)
        }
      },
    )
}
