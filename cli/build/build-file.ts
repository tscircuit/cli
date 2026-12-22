import fs from "node:fs"
import path from "node:path"
import type { PlatformConfig } from "@tscircuit/props"
import type { AnyCircuitElement } from "circuit-json"
import kleur from "kleur"
import { archiveCircuitJsonBuild } from "lib/shared/circuit-json-build-history"
import { analyzeCircuitJson } from "lib/shared/circuit-json-diagnostics"
import {
  collapseRepeatedIssues,
  getIssueTypeCountLines,
} from "lib/shared/collapse-repeated-issues"
import { writeBuildErrorsFile } from "lib/shared/write-build-errors-file"
import { generateCircuitJson } from "lib/shared/generate-circuit-json"
import { getPlatformConfigWithCliDefaults } from "lib/shared/get-platform-config-with-cli-defaults"
import type {
  AutorouterDiagnosticsOptions,
  AutoroutingPhaseResult,
} from "lib/shared/autorouter-diagnostics"
import type { SolverDiagnosticsOptions } from "lib/shared/solver-diagnostics"
import {
  type DrcIgnoreCounts,
  type DrcIgnoreOptions,
  filterDiagnosticsByDrcCategory,
} from "./drc-diagnostic-filter"
import { getAutoroutingHint } from "./get-autorouting-hint"

export type BuildFileOutcome = {
  ok: boolean
  circuitJson?: AnyCircuitElement[]
  hasErrors?: boolean
  ignoredDrcCount?: number
  ignoredDrcByCategory?: DrcIgnoreCounts
  /** Fatal error that should always cause exit code 1, even with --ignore-errors */
  isFatalError?: { errorType: string; message: string }
}

export const buildFile = async (
  input: string,
  output: string,
  projectDir: string,
  options?: {
    ignoreErrors?: boolean
    ignoreWarnings?: boolean
  } & DrcIgnoreOptions & {
      platformConfig?: PlatformConfig
      injectedProps?: Record<string, unknown>
      autorouterDiagnostics?: AutorouterDiagnosticsOptions
      solverDiagnostics?: SolverDiagnosticsOptions
    },
): Promise<BuildFileOutcome> => {
  try {
    console.log("Generating circuit JSON...")

    const normalizedInputPath = input.toLowerCase().replaceAll("\\", "/")
    const isPrebuiltCircuitJson =
      normalizedInputPath.endsWith(".circuit.json") ||
      normalizedInputPath.endsWith("/circuit.json")
    let circuitJson: AnyCircuitElement[] = []
    let autoroutingPhaseResults: AutoroutingPhaseResult[] = []

    if (isPrebuiltCircuitJson) {
      const parsed = JSON.parse(fs.readFileSync(input, "utf-8"))
      circuitJson = Array.isArray(parsed) ? parsed : []
    }

    // Get complete platform config with kicad_mod support
    const platformConfigWithCliDefaults = getPlatformConfigWithCliDefaults(
      options?.platformConfig,
      { projectDir },
    )

    if (!isPrebuiltCircuitJson) {
      const result = await generateCircuitJson({
        filePath: input,
        projectDir,
        platformConfig: platformConfigWithCliDefaults,
        injectedProps: options?.injectedProps,
        autorouterDiagnostics: options?.autorouterDiagnostics,
        solverDiagnostics: options?.solverDiagnostics,
      })
      circuitJson = result.circuitJson
      autoroutingPhaseResults = result.autoroutingPhaseResults
    }

    fs.mkdirSync(path.dirname(output), { recursive: true })
    archiveCircuitJsonBuild({ projectDir, outputPath: output })
    fs.writeFileSync(output, JSON.stringify(circuitJson, null, 2))
    console.log(`Circuit JSON written to ${path.relative(projectDir, output)}`)

    const diagnostics = analyzeCircuitJson(circuitJson)
    const filteredDiagnostics = filterDiagnosticsByDrcCategory({
      errors: diagnostics.errors,
      warnings: diagnostics.warnings,
      ignoreOptions: options,
    })
    const errorsFilePath = writeBuildErrorsFile(
      output,
      filteredDiagnostics.errors,
    )

    if (!options?.ignoreWarnings) {
      const { issuesToLog, omittedLines } = collapseRepeatedIssues(
        filteredDiagnostics.warnings,
      )
      for (const warn of issuesToLog) {
        const msg = warn.message || JSON.stringify(warn)
        console.log(kleur.yellow(msg))
      }
      for (const line of omittedLines) console.log(kleur.yellow(line))
    }

    if (!options?.ignoreErrors) {
      const { issuesToLog, omittedLines } = collapseRepeatedIssues(
        filteredDiagnostics.errors,
      )
      for (const err of issuesToLog) {
        const msg = err.message || JSON.stringify(err)
        console.error(kleur.red(msg))
        if (err.stack) {
          console.log(err.stack)
        }
      }
      for (const line of omittedLines) console.error(kleur.red(line))
      if (errorsFilePath) {
        console.error(
          kleur.red(
            [
              `${filteredDiagnostics.errors.length} error(s), all written to ${path.relative(projectDir, errorsFilePath)}:`,
              ...getIssueTypeCountLines(filteredDiagnostics.errors),
            ].join("\n"),
          ),
        )
        const autoroutingHint = getAutoroutingHint({
          circuitJson,
          errors: filteredDiagnostics.errors,
          autoroutingPhaseResults,
          isAutorouterDebugEnabled: options?.autorouterDiagnostics?.enabled,
        })
        if (autoroutingHint) console.error(kleur.yellow(autoroutingHint))
      }
    }

    return {
      ok: true,
      circuitJson,
      hasErrors:
        filteredDiagnostics.errors.length > 0 && !options?.ignoreErrors,
      ignoredDrcCount: filteredDiagnostics.ignoredCount,
      ignoredDrcByCategory: filteredDiagnostics.ignoredByCategory,
    }
  } catch (err) {
    console.error(err)
    if (err instanceof Error) {
      logTsxExtensionHint(err, input)
      logTypeReexportHint(err, input)
    }
    // Fatal error: circuit generation itself failed (not just analysis errors)
    return {
      ok: false,
      isFatalError: {
        errorType: "circuit_generation_failed",
        message: err instanceof Error ? err.message : String(err),
      },
    }
  }
}

const logTsxExtensionHint = (error: Error, entryFilePath: string) => {
  const lowerPath = entryFilePath.toLowerCase()
  const isTsEntry = lowerPath.endsWith(".ts") && !lowerPath.endsWith(".d.ts")
  const isAggregateError =
    error instanceof AggregateError || String(error).includes("AggregateError")
  if (!isTsEntry || !isAggregateError) return

  const entryFileName = path.basename(entryFilePath)
  console.error(
    [
      "",
      `It looks like "${entryFileName}" is a ".ts" file. tscircuit component files must use the ".tsx" extension.`,
      "Try renaming the file to .tsx and re-running the build.",
      "",
    ].join("\n"),
  )
}

const TYPE_REEXPORT_ERROR_REGEX =
  /SyntaxError: export '([^']+)' not found in '([^']+)'/

const logTypeReexportHint = (error: Error, entryFilePath: string) => {
  const match = String(error).match(TYPE_REEXPORT_ERROR_REGEX)
  if (!match) return
  const [, exportName, fromSpecifier] = match
  const entryFileName = path.basename(entryFilePath)
  console.error(
    [
      "",
      `It looks like "${entryFileName}" re-exports the type-only symbol "${exportName}" from "${fromSpecifier}" without the "type" modifier.`,
      "Type-only exports must be re-exported with `export type { ... }`.",
      "Try rewriting the statement as:",
      `  export type { ${exportName} } from "${fromSpecifier}"`,
      "",
    ].join("\n"),
  )
}
