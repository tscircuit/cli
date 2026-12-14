import fs from "node:fs"
import path from "node:path"
import { buildFilesWithWorkerPool } from "cli/build/worker-pool"
import type { BuildJobResult } from "cli/build/worker-types"
import kleur from "kleur"
import { getCircuitJsonOutputDirName } from "lib/shared/circuit-json-build-cache"
import { archiveCircuitJsonBuild } from "lib/shared/circuit-json-build-history"

export const resolveDevCircuitJsonOutputPath = (
  projectDir: string,
  componentFilePath: string,
) => {
  const relativeEntryPath = path.relative(projectDir, componentFilePath)
  const outputDirName = getCircuitJsonOutputDirName(relativeEntryPath)
  return path.join(projectDir, "dist", outputDirName, "circuit.json")
}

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

export type DevOutputBuildRunner = (params: {
  filePath: string
  outputPath: string
  projectDir: string
}) => Promise<BuildJobResult | undefined>

const defaultBuildRunner: DevOutputBuildRunner = async ({
  filePath,
  outputPath,
  projectDir,
}) => {
  const results = await buildFilesWithWorkerPool({
    files: [{ filePath, outputPath }],
    projectDir,
    concurrency: 1,
    buildOptions: {
      ignoreErrors: false,
      ignoreWarnings: false,
    },
  })
  return results[0]
}

export class DevOutputWriter {
  readonly projectDir: string
  readonly componentFilePath: string
  readonly distDir: string
  readonly outputPath: string

  private readonly debounceMs: number
  private readonly buildRunner: DevOutputBuildRunner
  private timer?: ReturnType<typeof setTimeout>
  private running?: Promise<void>
  private pending = false
  private stopped = false
  private buildSeq = 0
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
    this.distDir = path.join(this.projectDir, "dist")
    this.outputPath = resolveDevCircuitJsonOutputPath(
      this.projectDir,
      this.componentFilePath,
    )
    this.debounceMs = debounceMs
    this.buildRunner = buildRunner
  }

  isOutputPath(filePath: string): boolean {
    return isPathInsideDirectory(filePath, this.distDir)
  }

  scheduleBuild({ immediate = false }: { immediate?: boolean } = {}) {
    if (this.stopped) return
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
    await this.running
    this.notifyIdleIfDone()
  }

  private notifyIdleIfDone() {
    if (this.timer || this.running || this.pending) return
    const resolvers = this.idleResolvers.splice(0)
    for (const resolve of resolvers) resolve()
  }

  private startBuild(): Promise<void> {
    if (this.stopped || this.running) return this.running ?? Promise.resolve()
    this.pending = false

    const seq = ++this.buildSeq
    const outputDir = path.dirname(this.outputPath)
    const tempOutputPath = path.join(
      outputDir,
      `.circuit.json.${process.pid}.${seq}.tmp`,
    )

    this.running = (async () => {
      try {
        fs.mkdirSync(outputDir, { recursive: true })
        const result = await this.buildRunner({
          filePath: this.componentFilePath,
          outputPath: tempOutputPath,
          projectDir: this.projectDir,
        })

        if (this.stopped) return

        if (!result?.ok || !fs.existsSync(tempOutputPath)) {
          const reason =
            result?.isFatalError?.message ??
            result?.errors?.[0] ??
            "Circuit JSON build failed"
          console.error(
            kleur.red(
              `Failed to write dev outputs for ${path.relative(this.projectDir, this.componentFilePath)}: ${reason}`,
            ),
          )
          return
        }

        archiveCircuitJsonBuild({
          projectDir: this.projectDir,
          outputPath: this.outputPath,
        })
        fs.renameSync(tempOutputPath, this.outputPath)
        const relOutput = path
          .relative(this.projectDir, this.outputPath)
          .replaceAll("\\", "/")
        console.log(kleur.green(`Updated ${relOutput}`))
      } catch (error) {
        if (!this.stopped) {
          console.error(
            kleur.red(
              `Failed to write dev outputs: ${error instanceof Error ? error.message : String(error)}`,
            ),
          )
        }
      } finally {
        if (fs.existsSync(tempOutputPath)) {
          try {
            fs.unlinkSync(tempOutputPath)
          } catch {
            // ignore best-effort temp cleanup errors
          }
        }
      }
    })().finally(() => {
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
