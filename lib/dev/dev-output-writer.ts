import fs from "node:fs"
import path from "node:path"
import { Worker } from "node:worker_threads"
import type { PlatformConfig } from "@tscircuit/props"
import kleur from "kleur"
import { resolveBuildOptions } from "cli/build/resolve-build-options"
import type {
  BuildCompletedMessage,
  BuildFileMessage,
  WorkerOutputMessage,
} from "cli/build/worker-types"
import { loadRuntimeProjectConfig } from "lib/project-config"
import {
  findCircuitProjectDir,
  getCircuitJsonBuildOutputPath,
} from "lib/shared/circuit-json-build-cache"
import {
  BUILD_HISTORY_DIR_NAME,
  archiveCircuitJsonBuild,
} from "lib/shared/circuit-json-build-history"
import { mergePlatformConfigs } from "lib/shared/platform-config-utils"

const isPathInside = (childPath: string, parentPath: string) => {
  const relative = path.relative(parentPath, childPath)
  return (
    relative === "" ||
    (!relative.startsWith("..") && !path.isAbsolute(relative))
  )
}

const resolveBuildWorkerPath = (): string => {
  const candidates = [
    path.resolve(import.meta.dir, "../../cli/build/build.worker.ts"),
    path.join(import.meta.dir, "build", "build.worker.js"),
    path.resolve(import.meta.dir, "../cli/build/build.worker.js"),
    path.join(import.meta.dir, "build.worker.js"),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  return candidates[0]!
}

/**
 * Rebuilds and atomically updates `dist/<board>/circuit.json` in a fresh
 * worker thread so external tools can follow `tsci dev --write-outputs`
 * without stale ESM module caches or partial reads.
 */
export class DevOutputWriter {
  readonly componentFilePath: string
  readonly buildProjectDir: string
  readonly outputPath: string
  readonly outputDir: string

  private stopped = false
  private pendingRebuild = false
  private activeLoopPromise: Promise<void> | null = null
  private activeWorker: Worker | null = null

  constructor({ componentFilePath }: { componentFilePath: string }) {
    this.componentFilePath = path.resolve(componentFilePath)
    this.buildProjectDir = findCircuitProjectDir(this.componentFilePath)
    this.outputPath = getCircuitJsonBuildOutputPath(this.componentFilePath)
    this.outputDir = path.dirname(this.outputPath)
  }

  isOutputPath(absoluteFilePath: string): boolean {
    const resolved = path.resolve(absoluteFilePath)
    if (resolved === this.componentFilePath) {
      return false
    }
    const historyDir = path.join(this.buildProjectDir, BUILD_HISTORY_DIR_NAME)
    return (
      isPathInside(resolved, this.outputDir) ||
      isPathInside(resolved, historyDir)
    )
  }

  scheduleBuild(): Promise<void> {
    if (this.stopped) return Promise.resolve()
    // Avoid overwriting an explicitly selected prebuilt circuit.json target onto itself.
    if (this.outputPath === this.componentFilePath) return Promise.resolve()

    this.pendingRebuild = true
    if (!this.activeLoopPromise) {
      this.activeLoopPromise = this.drainBuilds().finally(() => {
        this.activeLoopPromise = null
      })
    }
    return this.activeLoopPromise
  }

  async stop(): Promise<void> {
    this.stopped = true
    this.pendingRebuild = false
    const worker = this.activeWorker
    this.activeWorker = null
    if (worker) {
      await worker.terminate().catch(() => {})
    }
    if (this.activeLoopPromise) {
      await this.activeLoopPromise.catch(() => {})
    }
  }

  private async drainBuilds(): Promise<void> {
    while (this.pendingRebuild && !this.stopped) {
      this.pendingRebuild = false
      try {
        await this.runSingleBuild()
      } catch (error) {
        if (!this.stopped) {
          console.error(
            kleur.red(
              `Failed to write dev outputs: ${error instanceof Error ? error.message : String(error)}`,
            ),
          )
        }
      }
    }
  }

  private async runSingleBuild(): Promise<void> {
    const projectConfig = await loadRuntimeProjectConfig(this.buildProjectDir)
    const { options: resolvedOptions } = resolveBuildOptions({
      projectConfig,
    })

    const commandPlatformConfig: PlatformConfig | undefined =
      resolvedOptions.routingDisabled ? { routingDisabled: true } : undefined
    const platformConfig = mergePlatformConfigs(
      projectConfig?.platformConfig,
      commandPlatformConfig,
    )

    fs.mkdirSync(this.outputDir, { recursive: true })
    const stagedOutputPath = path.join(
      this.outputDir,
      `.circuit.json.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`,
    )

    const worker = new Worker(resolveBuildWorkerPath())
    this.activeWorker = worker

    try {
      const result = await new Promise<BuildCompletedMessage>(
        (resolve, reject) => {
          let settled = false
          const finish = (
            outcome:
              | { ok: true; value: BuildCompletedMessage }
              | { ok: false; error: unknown },
          ) => {
            if (settled) return
            settled = true
            worker.off("message", onMessage)
            worker.off("error", onError)
            worker.off("exit", onExit)
            if (outcome.ok) resolve(outcome.value)
            else reject(outcome.error)
          }

          // Resolve immediately on the completion message so open timers in user
          // code (such as setInterval) cannot stall output updates.
          const onMessage = (message: WorkerOutputMessage) => {
            if (message.message_type === "build_completed") {
              finish({ ok: true, value: message })
            }
          }
          const onError = (error: Error) => finish({ ok: false, error })
          const onExit = (code: number) =>
            finish({
              ok: false,
              error: new Error(
                `Dev output worker exited before reporting completion (code ${code})`,
              ),
            })

          worker.on("message", onMessage)
          worker.on("error", onError)
          worker.on("exit", onExit)

          const message: BuildFileMessage = {
            message_type: "build_file",
            file_path: this.componentFilePath,
            output_path: stagedOutputPath,
            project_dir: this.buildProjectDir,
            options: {
              ignoreErrors: true,
              ignoreWarnings: true,
              platformConfig,
            },
          }
          worker.postMessage(message)
        },
      )

      if (this.stopped) return

      if (!result.ok) {
        const errorMessage =
          result.isFatalError?.message ??
          result.errors[0] ??
          "Circuit generation failed"
        console.error(kleur.red(`Failed to write dev outputs: ${errorMessage}`))
        return
      }

      if (fs.existsSync(stagedOutputPath)) {
        archiveCircuitJsonBuild({
          projectDir: this.buildProjectDir,
          outputPath: this.outputPath,
        })
        fs.renameSync(stagedOutputPath, this.outputPath)
        console.log(
          kleur.green(
            `Outputs written to ${path.relative(this.buildProjectDir, this.outputPath)}`,
          ),
        )
      }
    } finally {
      if (this.activeWorker === worker) {
        this.activeWorker = null
      }
      await worker.terminate().catch(() => {})
      fs.rmSync(stagedOutputPath, { force: true })
    }
  }
}
