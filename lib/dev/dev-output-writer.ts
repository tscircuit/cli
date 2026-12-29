import fs from "node:fs"
import path from "node:path"
import { Worker } from "node:worker_threads"
import type { PlatformConfig } from "@tscircuit/props"
import type {
  BuildCompletedMessage,
  BuildFileMessage,
  BuildJobResult,
  WorkerOutputMessage,
} from "cli/build/worker-types"
import kleur from "kleur"
import { loadRuntimeProjectConfig } from "lib/project-config"
import { getCircuitJsonOutputDirName } from "lib/shared/circuit-json-build-cache"
import {
  BUILD_HISTORY_DIR_NAME,
  archiveCircuitJsonBuild,
} from "lib/shared/circuit-json-build-history"
import { isCircuitJsonFile } from "lib/shared/is-circuit-json-file"
import { BUILD_ERRORS_FILE_NAME } from "lib/shared/write-build-errors-file"

const DEFAULT_DEV_BUILD_TIMEOUT_MS = 3 * 60 * 1000

export const isPathInsideDirectory = (
  targetPath: string,
  parentDir: string,
): boolean => {
  const relative = path.relative(
    path.resolve(parentDir),
    path.resolve(targetPath),
  )
  return (
    relative === "" ||
    (!relative.startsWith("..") && !path.isAbsolute(relative))
  )
}

export const resolveDevBuildProjectDir = (
  projectDir: string,
  componentFilePath: string,
): string => {
  const resolvedComponentPath = path.resolve(componentFilePath)
  let currentDir = path.dirname(resolvedComponentPath)

  while (true) {
    if (fs.existsSync(path.join(currentDir, "package.json"))) {
      return currentDir
    }
    const parentDir = path.dirname(currentDir)
    if (parentDir === currentDir) break
    currentDir = parentDir
  }

  return path.resolve(projectDir)
}

export const resolveDevCircuitJsonOutputPath = (
  projectDir: string,
  componentFilePath: string,
): string => {
  const resolvedComponentPath = path.resolve(componentFilePath)
  const buildProjectDir = resolveDevBuildProjectDir(
    projectDir,
    resolvedComponentPath,
  )
  const distDir = path.join(buildProjectDir, "dist")
  if (
    isCircuitJsonFile(resolvedComponentPath) &&
    isPathInsideDirectory(resolvedComponentPath, distDir)
  ) {
    return resolvedComponentPath
  }
  const relativeEntryPath = path.relative(
    buildProjectDir,
    resolvedComponentPath,
  )
  const outputDirName = getCircuitJsonOutputDirName(relativeEntryPath)
  return path.join(distDir, outputDirName, "circuit.json")
}

const getBuildWorkerEntrypointPath = (): string => {
  const candidates = [
    path.resolve(import.meta.dir, "../../cli/build/build.worker.ts"),
    path.resolve(import.meta.dir, "../cli/build/build.worker.js"),
    path.resolve(import.meta.dir, "build/build.worker.js"),
    path.resolve(import.meta.dir, "build.worker.js"),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  return candidates[0]!
}

const runIsolatedBuildJob = async ({
  filePath,
  outputPath,
  projectDir,
  platformConfig,
  timeoutMs = DEFAULT_DEV_BUILD_TIMEOUT_MS,
  signal,
}: {
  filePath: string
  outputPath: string
  projectDir: string
  platformConfig?: PlatformConfig
  timeoutMs?: number
  signal?: AbortSignal
}): Promise<BuildJobResult> => {
  if (signal?.aborted) {
    throw new Error("Dev output build cancelled")
  }

  const worker = new Worker(getBuildWorkerEntrypointPath())

  return await new Promise<BuildJobResult>((resolve, reject) => {
    let settled = false
    let timeoutId: ReturnType<typeof setTimeout> | undefined

    const cleanup = () => {
      if (timeoutId) {
        clearTimeout(timeoutId)
        timeoutId = undefined
      }
      signal?.removeEventListener("abort", onAbort)
      void worker.terminate().catch(() => undefined)
    }

    const onAbort = () => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error("Dev output build cancelled"))
    }

    signal?.addEventListener("abort", onAbort, { once: true })

    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timeoutId = setTimeout(() => {
        if (settled) return
        settled = true
        cleanup()
        reject(new Error(`Dev output build timed out after ${timeoutMs}ms`))
      }, timeoutMs)
    }

    worker.on("message", (message: WorkerOutputMessage) => {
      if (settled || message.message_type !== "build_completed") return
      settled = true
      const completed = message as BuildCompletedMessage
      cleanup()
      resolve({
        filePath: completed.file_path,
        outputPath: completed.output_path,
        glbOutputPath: completed.glb_output_path,
        stepOutputPath: completed.step_output_path,
        previewOutputDir: completed.preview_output_dir,
        glbOk: completed.glb_ok,
        glbError: completed.glb_error,
        stepOk: completed.step_ok,
        stepError: completed.step_error,
        previewOk: completed.preview_ok,
        previewError: completed.preview_error,
        ok: completed.ok,
        hasErrors: completed.hasErrors,
        ignoredDrcCount: completed.ignoredDrcCount,
        ignoredDrcByCategory: completed.ignoredDrcByCategory,
        isFatalError: completed.isFatalError,
        errors: completed.errors,
        warnings: completed.warnings,
        durationMs: completed.durationMs,
      })
    })

    worker.on("error", (error) => {
      if (settled) return
      settled = true
      cleanup()
      reject(error instanceof Error ? error : new Error(String(error)))
    })

    worker.on("exit", (code) => {
      if (settled) return
      settled = true
      cleanup()
      reject(
        new Error(
          `Dev output build worker exited unexpectedly with code ${code}`,
        ),
      )
    })

    const request: BuildFileMessage = {
      message_type: "build_file",
      file_path: filePath,
      output_path: outputPath,
      project_dir: projectDir,
      options: {
        platformConfig,
      },
    }
    worker.postMessage(request)
  })
}

export type DevOutputBuildRunner = (params: {
  filePath: string
  outputPath: string
  projectDir: string
  signal?: AbortSignal
}) => Promise<BuildJobResult | undefined>

const defaultBuildRunner: DevOutputBuildRunner = async ({
  filePath,
  outputPath,
  projectDir,
  signal,
}) => {
  const projectConfig = await loadRuntimeProjectConfig(projectDir)
  const platformConfig: PlatformConfig | undefined = projectConfig?.build
    ?.routingDisabled
    ? { routingDisabled: true }
    : undefined
  const envWorkerTimeoutMs = Number.parseInt(
    process.env.TSCIRCUIT_BUILD_WORKER_TIMEOUT_MS || "",
    10,
  )
  const timeoutMs = Number.isFinite(envWorkerTimeoutMs)
    ? envWorkerTimeoutMs
    : (projectConfig?.build?.workerTimeoutMs ?? DEFAULT_DEV_BUILD_TIMEOUT_MS)

  return await runIsolatedBuildJob({
    filePath,
    outputPath,
    projectDir,
    platformConfig,
    timeoutMs,
    signal,
  })
}

export class DevOutputWriter {
  readonly projectDir: string
  readonly buildProjectDir: string
  readonly componentFilePath: string
  readonly distDir: string
  readonly buildHistoryDir: string
  readonly outputPath: string

  private readonly debounceMs: number
  private readonly buildRunner: DevOutputBuildRunner
  private timer?: ReturnType<typeof setTimeout>
  private running?: Promise<void>
  private activeAbortController?: AbortController
  private pending = false
  private stopped = false
  private hasArchivedPreexistingOutput = false
  private idleResolvers: Array<() => void> = []

  constructor({
    projectDir,
    componentFilePath,
    debounceMs = 150,
    buildRunner = defaultBuildRunner,
  }: {
    projectDir: string
    componentFilePath: string
    debounceMs?: number
    buildRunner?: DevOutputBuildRunner
  }) {
    this.projectDir = path.resolve(projectDir)
    this.componentFilePath = path.resolve(componentFilePath)
    this.buildProjectDir = resolveDevBuildProjectDir(
      this.projectDir,
      this.componentFilePath,
    )
    this.distDir = path.join(this.buildProjectDir, "dist")
    this.buildHistoryDir = path.join(
      this.buildProjectDir,
      BUILD_HISTORY_DIR_NAME,
    )
    this.outputPath = resolveDevCircuitJsonOutputPath(
      this.projectDir,
      this.componentFilePath,
    )
    this.debounceMs = debounceMs
    this.buildRunner = buildRunner
  }

  isGeneratedPath(filePath: string): boolean {
    const resolvedPath = path.resolve(filePath)
    if (resolvedPath === this.componentFilePath) {
      return false
    }
    return (
      isPathInsideDirectory(resolvedPath, this.distDir) ||
      isPathInsideDirectory(resolvedPath, this.buildHistoryDir)
    )
  }

  scheduleBuild({ immediate = false }: { immediate?: boolean } = {}): void {
    if (this.stopped || this.outputPath === this.componentFilePath) return
    this.pending = true
    if (this.running) return

    clearTimeout(this.timer)
    this.timer = setTimeout(
      () => {
        this.timer = undefined
        void this.startBuild()
      },
      immediate ? 0 : this.debounceMs,
    )
  }

  async waitForIdle(): Promise<void> {
    if (!this.timer && !this.running && !this.pending) return
    await new Promise<void>((resolve) => {
      this.idleResolvers.push(resolve)
    })
  }

  async stop(): Promise<void> {
    this.stopped = true
    this.pending = false
    clearTimeout(this.timer)
    this.timer = undefined
    this.activeAbortController?.abort()
    await this.running
    this.notifyIdleIfDone()
  }

  private notifyIdleIfDone(): void {
    if (this.timer || this.running || this.pending) return
    const resolvers = this.idleResolvers.splice(0)
    for (const resolve of resolvers) resolve()
  }

  private startBuild(): Promise<void> {
    if (this.stopped || this.running) return this.running ?? Promise.resolve()
    this.pending = false

    const outputDir = path.dirname(this.outputPath)
    const abortController = new AbortController()
    this.activeAbortController = abortController

    this.running = (async () => {
      let stagingDir: string | undefined
      try {
        fs.mkdirSync(outputDir, { recursive: true })
        stagingDir = fs.mkdtempSync(path.join(outputDir, ".dev-output-"))
        const tempOutputPath = path.join(stagingDir, "circuit.json")

        const result = await this.buildRunner({
          filePath: this.componentFilePath,
          outputPath: tempOutputPath,
          projectDir: this.buildProjectDir,
          signal: abortController.signal,
        })

        if (this.stopped || abortController.signal.aborted) return

        if (!result?.ok || !fs.existsSync(tempOutputPath)) {
          const reason =
            result?.isFatalError?.message ??
            result?.errors?.[0] ??
            "Circuit JSON build failed"
          console.error(
            kleur.red(
              `Failed to write dev outputs for ${path.relative(this.buildProjectDir, this.componentFilePath)}: ${reason}`,
            ),
          )
          return
        }

        if (!this.hasArchivedPreexistingOutput) {
          archiveCircuitJsonBuild({
            projectDir: this.buildProjectDir,
            outputPath: this.outputPath,
          })
          this.hasArchivedPreexistingOutput = true
        }

        fs.renameSync(tempOutputPath, this.outputPath)

        const stagedErrorsPath = path.join(stagingDir, BUILD_ERRORS_FILE_NAME)
        const targetErrorsPath = path.join(outputDir, BUILD_ERRORS_FILE_NAME)
        if (fs.existsSync(stagedErrorsPath)) {
          fs.renameSync(stagedErrorsPath, targetErrorsPath)
        } else {
          fs.rmSync(targetErrorsPath, { force: true })
        }

        const relOutput = path
          .relative(this.buildProjectDir, this.outputPath)
          .replaceAll("\\", "/")
        console.log(kleur.green(`Updated ${relOutput}`))
      } catch (error) {
        if (!this.stopped && !abortController.signal.aborted) {
          console.error(
            kleur.red(
              `Failed to write dev outputs: ${error instanceof Error ? error.message : String(error)}`,
            ),
          )
        }
      } finally {
        if (stagingDir && fs.existsSync(stagingDir)) {
          try {
            fs.rmSync(stagingDir, { recursive: true, force: true })
          } catch {
            // ignore best-effort staging directory cleanup errors
          }
        }
      }
    })().finally(() => {
      if (this.activeAbortController === abortController) {
        this.activeAbortController = undefined
      }
      this.running = undefined
      if (!this.stopped && this.pending) {
        this.scheduleBuild()
      } else {
        this.notifyIdleIfDone()
      }
    })

    return this.running
  }
}
