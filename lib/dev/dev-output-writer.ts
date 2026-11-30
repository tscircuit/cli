import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { Worker } from "node:worker_threads"
import { getCircuitJsonOutputDirName } from "lib/shared/circuit-json-build-cache"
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
    let result: DevOutputBuildResult | undefined
    let error: Error | undefined
    worker.on("message", (message: DevOutputBuildResult) => {
      result = message
    })
    worker.on("error", (workerError) => {
      error = workerError
    })
    worker.on("exit", (code) => {
      if (code === 0 && result?.ok && !error) resolve()
      else {
        reject(
          error ??
            new Error(result?.error ?? `Output build worker exited (${code})`),
        )
      }
    })
  })

/** Serialize output builds and keep one trailing rebuild for edits during a build. */
export class DevOutputWriter {
  readonly outputPath: string
  private started = false
  private stopped = false
  private pending = false
  private timer?: ReturnType<typeof setTimeout>
  private running?: Promise<void>

  constructor(
    private options: { componentFilePath: string; projectDir: string },
  ) {
    const relativeEntryPath = path.relative(
      options.projectDir,
      options.componentFilePath,
    )
    this.outputPath = path.join(
      options.projectDir,
      "dist",
      getCircuitJsonOutputDirName(relativeEntryPath),
      "circuit.json",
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
      await buildInWorker({ ...this.options, outputPath: stagedOutputPath })
      if (this.stopped) return
      archiveCircuitJsonBuild({
        projectDir: this.options.projectDir,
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
