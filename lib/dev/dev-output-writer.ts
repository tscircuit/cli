import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { Worker } from "node:worker_threads"
import {
  findCircuitProjectDir,
  getCircuitJsonBuildOutputPath,
} from "lib/shared/circuit-json-build-cache"
import { archiveCircuitJsonBuild } from "lib/shared/circuit-json-build-history"

export type DevOutputBuildJob = {
  componentFilePath: string
  projectDir: string
  outputPath: string
}

export type DevOutputBuildResult = { ok: boolean; error?: string }

const getWorkerPath = () => {
  const sourcePath = fileURLToPath(
    new URL("./dev-output-writer.worker.ts", import.meta.url),
  )
  if (fs.existsSync(sourcePath)) return sourcePath

  // Both published bundles (dist/cli/main.js and dist/lib/index.js) share this path.
  return fileURLToPath(
    new URL("../lib/dev/dev-output-writer.worker.js", import.meta.url),
  )
}

const buildInWorker = (job: DevOutputBuildJob): Promise<void> =>
  new Promise((resolve, reject) => {
    // A fresh worker also reloads imported dependencies, not just the entry file.
    const worker = new Worker(getWorkerPath(), { workerData: job })
    let settled = false
    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      // User modules may leave timers open after the result is ready.
      // Wait for termination before publishing outputs or cleaning up staging.
      void worker.terminate().then(() => {
        if (error) reject(error)
        else resolve()
      }, reject)
    }
    worker.once("message", (result: DevOutputBuildResult) => {
      finish(
        result.ok
          ? undefined
          : new Error(result.error ?? "Output build failed"),
      )
    })
    worker.once("error", finish)
    worker.once("exit", (code) => {
      finish(new Error(`Output build worker exited without a result (${code})`))
    })
  })

/** Serialize output builds and keep one trailing rebuild for edits during a build. */
export class DevOutputWriter {
  readonly outputPath: string
  private readonly buildProjectDir: string
  private started = false
  private stopped = false
  private pending = false
  private timer?: ReturnType<typeof setTimeout>
  private running?: Promise<void>

  constructor(
    private options: { componentFilePath: string; projectDir: string },
  ) {
    this.buildProjectDir = findCircuitProjectDir(options.componentFilePath)
    this.outputPath = getCircuitJsonBuildOutputPath(options.componentFilePath)
  }

  isGeneratedOutputPath(filePath: string) {
    const relativePath = path.relative(path.dirname(this.outputPath), filePath)
    return (
      relativePath === "circuit.json" ||
      relativePath.split(path.sep)[0].startsWith(".tsci-dev-")
    )
  }

  async start() {
    if (this.stopped) return
    this.started = true
    console.log(
      `Writing build outputs to ${path.relative(this.options.projectDir, this.outputPath)}`,
    )
    this.pending = true
    await this.flush()
  }

  requestBuild() {
    if (this.stopped) return
    this.pending = true
    if (!this.started || this.running || this.timer) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.flush()
    }, 100)
  }

  private flush(): Promise<void> {
    if (this.running) return this.running
    this.running = (async () => {
      while (this.pending && !this.stopped) {
        this.pending = false
        try {
          await this.writeOutputs()
        } catch (error) {
          console.error(`Failed to write build outputs: ${error}`)
        }
      }
    })().finally(() => {
      this.running = undefined
      if (this.pending) this.requestBuild()
    })
    return this.running
  }

  private async writeOutputs() {
    if (
      path.resolve(this.outputPath) ===
      path.resolve(this.options.componentFilePath)
    ) {
      throw new Error(`Build output would overwrite input: ${this.outputPath}`)
    }

    fs.mkdirSync(path.dirname(this.outputPath), { recursive: true })
    const stagingDir = fs.mkdtempSync(
      path.join(path.dirname(this.outputPath), ".tsci-dev-"),
    )
    try {
      const stagedOutputPath = path.join(stagingDir, "circuit.json")
      await buildInWorker({
        componentFilePath: this.options.componentFilePath,
        projectDir: this.buildProjectDir,
        outputPath: stagedOutputPath,
      })
      if (this.stopped) return
      archiveCircuitJsonBuild({
        projectDir: this.buildProjectDir,
        outputPath: this.outputPath,
      })
      // Readers always see a complete, successfully generated circuit JSON.
      fs.renameSync(stagedOutputPath, this.outputPath)
    } finally {
      fs.rmSync(stagingDir, { recursive: true, force: true })
    }
  }

  async stop() {
    this.stopped = true
    this.pending = false
    clearTimeout(this.timer)
    await this.running
  }
}
