import fs from "node:fs"
import path from "node:path"
import type { PlatformConfig } from "@tscircuit/props"
import type { AnyCircuitElement } from "circuit-json"
import { loadRuntimeProjectConfig } from "lib/project-config"
import { archiveCircuitJsonBuild } from "../../lib/shared/circuit-json-build-history"
import { analyzeCircuitJson } from "../../lib/shared/circuit-json-diagnostics"
import {
  collapseRepeatedIssues,
  getIssueTypeCountLines,
} from "../../lib/shared/collapse-repeated-issues"
import { writeBuildErrorsFile } from "../../lib/shared/write-build-errors-file"
import { generateCircuitJson } from "../../lib/shared/generate-circuit-json"
import { getPlatformConfigWithCliDefaults } from "../../lib/shared/get-platform-config-with-cli-defaults"
import { mergePlatformConfigs } from "../../lib/shared/platform-config-utils"
import { registerStaticAssetLoaders } from "../../lib/shared/register-static-asset-loaders"
import { filterDiagnosticsByDrcCategory } from "./drc-diagnostic-filter"
import { getRoutingRecoveryHint } from "./get-routing-recovery-hint"
import { DEFAULT_IMAGE_FORMAT_SELECTION } from "./image-format-selection"
import {
  writeGlbFromCircuitJson,
  writeImageAssetsFromCircuitJson,
  writeStepFromCircuitJson,
} from "./worker-output-generators"
import type { BuildCompletedMessage, BuildFileMessage } from "./worker-types"

type WorkerLogger = (...args: unknown[]) => void
type WorkerStatusReporter = (statusLine: string | null) => void

const loadCircuitJsonFromInputFile = (
  filePath: string,
): AnyCircuitElement[] => {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8"))
  return Array.isArray(parsed) ? parsed : []
}

export const handleBuildFile = async (
  filePath: string,
  outputPath: string,
  glbOutputPath: string | undefined,
  stepOutputPath: string | undefined,
  previewOutputDir: string | undefined,
  projectDir: string,
  options: BuildFileMessage["options"],
  workerLog: WorkerLogger,
  workerStatus: WorkerStatusReporter,
): Promise<BuildCompletedMessage> => {
  const errors: string[] = []
  const warnings: string[] = []
  const startedAt = options?.profile ? performance.now() : 0

  try {
    workerLog(
      `Generating circuit JSON for ${path.relative(projectDir, filePath)}...`,
    )

    await registerStaticAssetLoaders(undefined, projectDir)

    const projectConfig = await loadRuntimeProjectConfig(projectDir)
    const platformConfig = mergePlatformConfigs(
      projectConfig?.platformConfig,
      options?.platformConfig as PlatformConfig,
    )
    const platformConfigWithCliDefaults = getPlatformConfigWithCliDefaults(
      platformConfig,
      { projectDir },
    )

    const normalizedInputPath = filePath.toLowerCase().replaceAll("\\", "/")
    const isPrebuiltCircuitJson =
      normalizedInputPath.endsWith(".circuit.json") ||
      normalizedInputPath.endsWith("/circuit.json")

    const { circuitJson, hasFailedRoutingPhase } = isPrebuiltCircuitJson
      ? {
          circuitJson: loadCircuitJsonFromInputFile(filePath),
          hasFailedRoutingPhase: false,
        }
      : await generateCircuitJson({
          filePath,
          projectDir,
          platformConfig: platformConfigWithCliDefaults,
          injectedProps: options?.injectedProps,
          autorouterDiagnostics: options?.autorouterDiagnostics
            ? {
                ...options.autorouterDiagnostics,
                log: (message) => workerLog(message),
              }
            : undefined,
          solverDiagnostics: options?.solverDiagnostics
            ? {
                ...options.solverDiagnostics,
                log: (message) => workerLog(message),
              }
            : undefined,
          onAsyncEffectStatus: (asyncEffectName) => {
            workerStatus(`waiting on ${asyncEffectName}…`)
          },
        })

    fs.mkdirSync(path.dirname(outputPath), { recursive: true })
    archiveCircuitJsonBuild({
      projectDir,
      outputPath,
      warn: (message) => workerLog(message),
    })
    fs.writeFileSync(outputPath, JSON.stringify(circuitJson, null, 2))

    workerLog(
      `Circuit JSON written to ${path.relative(projectDir, outputPath)}`,
    )

    const diagnostics = analyzeCircuitJson(circuitJson)
    const filteredDiagnostics = filterDiagnosticsByDrcCategory({
      errors: diagnostics.errors,
      warnings: diagnostics.warnings,
      ignoreOptions: options,
    })
    const errorsFilePath = writeBuildErrorsFile(
      outputPath,
      filteredDiagnostics.errors,
    )

    // The result keeps every message; only the log is collapsed.
    if (!options?.ignoreWarnings) {
      const { issuesToLog, omittedLines } = collapseRepeatedIssues(
        filteredDiagnostics.warnings,
      )
      const loggedWarnings = new Set(issuesToLog)
      for (const warn of filteredDiagnostics.warnings) {
        const msg = warn.message || JSON.stringify(warn)
        warnings.push(msg)
        if (loggedWarnings.has(warn)) workerLog(`Warning: ${msg}`)
      }
      for (const line of omittedLines) workerLog(`Warning: ${line}`)
    }

    if (!options?.ignoreErrors) {
      const { issuesToLog, omittedLines } = collapseRepeatedIssues(
        filteredDiagnostics.errors,
      )
      const loggedErrors = new Set(issuesToLog)
      for (const err of filteredDiagnostics.errors) {
        const msg = err.message || JSON.stringify(err)
        errors.push(msg)
        if (loggedErrors.has(err)) workerLog(`Error: ${msg}`)
      }
      for (const line of omittedLines) workerLog(`Error: ${line}`)
      if (errorsFilePath) {
        workerLog(
          `${filteredDiagnostics.errors.length} error(s), all written to ${path.relative(projectDir, errorsFilePath)}:`,
        )
        for (const line of getIssueTypeCountLines(filteredDiagnostics.errors)) {
          workerLog(line)
        }
        if (
          !isPrebuiltCircuitJson &&
          !options?.ignoreRoutingDrc &&
          !platformConfigWithCliDefaults.routingDisabled
        ) {
          const hint = getRoutingRecoveryHint({
            errors: filteredDiagnostics.errors,
            hasFailedRoutingPhase,
          })
          if (hint) workerLog(hint)
        }
      }
    }

    const hasErrors =
      filteredDiagnostics.errors.length > 0 && !options?.ignoreErrors
    let glbOk: boolean | undefined
    let glbError: string | undefined
    let stepOk: boolean | undefined
    let stepError: string | undefined
    let previewOk: boolean | undefined
    let previewError: string | undefined

    if (glbOutputPath) {
      try {
        workerLog(
          `Converting ${path.relative(projectDir, outputPath)} to GLB in same worker...`,
        )
        await writeGlbFromCircuitJson(circuitJson, glbOutputPath)
        glbOk = true
      } catch (err) {
        glbOk = false
        glbError = err instanceof Error ? err.message : String(err)
        workerLog(`GLB conversion error: ${glbError}`)
      }
    }

    if (stepOutputPath) {
      try {
        workerLog(
          `Converting ${path.relative(projectDir, outputPath)} to STEP in same worker...`,
        )
        await writeStepFromCircuitJson(circuitJson, stepOutputPath)
        stepOk = true
      } catch (err) {
        stepOk = false
        stepError = err instanceof Error ? err.message : String(err)
        workerLog(`STEP conversion error: ${stepError}`)
      }
    }

    if (options?.generatePreviewAssets) {
      try {
        const resolvedPreviewOutputDir =
          previewOutputDir ?? path.dirname(outputPath)
        workerLog(
          `Generating preview assets for ${path.relative(projectDir, resolvedPreviewOutputDir)} in same worker...`,
        )
        await writeImageAssetsFromCircuitJson(circuitJson, {
          outputDir: resolvedPreviewOutputDir,
          imageFormats: options?.imageFormats ?? DEFAULT_IMAGE_FORMAT_SELECTION,
          pcbSnapshotSettings: options?.pcbSnapshotSettings,
        })
        previewOk = true
      } catch (err) {
        previewOk = false
        previewError = err instanceof Error ? err.message : String(err)
        workerLog(`Preview generation error: ${previewError}`)
      }
    }

    return {
      message_type: "build_completed",
      file_path: filePath,
      output_path: outputPath,
      circuit_json_path: outputPath,
      glb_output_path: glbOutputPath,
      step_output_path: stepOutputPath,
      preview_output_dir: previewOutputDir,
      glb_ok: glbOk,
      glb_error: glbError,
      step_ok: stepOk,
      step_error: stepError,
      preview_ok: previewOk,
      preview_error: previewError,
      ok: true,
      hasErrors,
      ignoredDrcCount: filteredDiagnostics.ignoredCount,
      ignoredDrcByCategory: filteredDiagnostics.ignoredByCategory,
      errors,
      warnings,
      durationMs: options?.profile ? performance.now() - startedAt : undefined,
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    errors.push(errorMsg)
    workerLog(`Build error: ${errorMsg}`)

    return {
      message_type: "build_completed",
      file_path: filePath,
      output_path: outputPath,
      circuit_json_path: outputPath,
      glb_output_path: glbOutputPath,
      step_output_path: stepOutputPath,
      preview_output_dir: previewOutputDir,
      ok: false,
      hasErrors: true,
      isFatalError: {
        errorType: "circuit_generation_failed",
        message: errorMsg,
      },
      errors,
      warnings,
      durationMs: options?.profile ? performance.now() - startedAt : undefined,
    }
  } finally {
    workerStatus(null)
  }
}
