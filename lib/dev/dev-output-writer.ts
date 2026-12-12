import { type ChildProcess, spawn } from "node:child_process"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import kleur from "kleur"

const resolveCliMainPath = (): string => {
  const candidates = [
    path.resolve(import.meta.dir, "../../cli/main.ts"),
    path.resolve(import.meta.dir, "main.js"),
    path.resolve(import.meta.dir, "../cli/main.js"),
    path.resolve(import.meta.dir, "../../dist/cli/main.js"),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  return candidates[0]!
}

const getChildBuildEnv = (): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    TSCI_SKIP_CLI_UPDATE: "true",
    TSCI_SKIP_SKILL_SETUP: "true",
  }
  try {
    const cliRequire = createRequire(import.meta.url)
    const reactPkgPath = cliRequire.resolve("react/package.json")
    const cliNodeModulesDir = path.dirname(path.dirname(reactPkgPath))
    const entries = env.NODE_PATH
      ? env.NODE_PATH.split(path.delimiter).filter(Boolean)
      : []
    if (!entries.includes(cliNodeModulesDir)) {
      entries.push(cliNodeModulesDir)
    }
    env.NODE_PATH = entries.join(path.delimiter)
  } catch {
    // Ignore if react is not resolvable from CLI context
  }
  return env
}

export interface DevOutputWriterOptions {
  getComponentFilePath: () => string
  getOutputPath: () => string
  projectDir: string
  debounceMs?: number
}

/**
 * Coalesces initial and incremental dev rebuilds so `tsci dev --write-outputs`
 * writes up-to-date build outputs (such as `dist/<board>/circuit.json`) in an
 * isolated child process without stale ESM module caches or blocking the server.
 */
export class DevOutputWriter {
  private readonly getComponentFilePath: () => string
  private readonly getOutputPath: () => string
  private readonly projectDir: string
  private readonly debounceMs: number
  private stopped = false
  private running = false
  private pendingRebuild = false
  private debounceTimer?: ReturnType<typeof setTimeout>
  private activeChild?: ChildProcess
  private drainWaiters: Array<() => void> = []

  constructor({
    getComponentFilePath,
    getOutputPath,
    projectDir,
    debounceMs = 50,
  }: DevOutputWriterOptions) {
    this.getComponentFilePath = getComponentFilePath
    this.getOutputPath = getOutputPath
    this.projectDir = projectDir
    this.debounceMs = debounceMs
  }

  scheduleBuild({ immediate = false }: { immediate?: boolean } = {}): void {
    if (this.stopped) return
    this.pendingRebuild = true

    if (this.running) {
      return
    }

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = undefined
    }

    if (immediate || this.debounceMs <= 0) {
      void this.drainLoop()
      return
    }

    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = undefined
      void this.drainLoop()
    }, this.debounceMs)
  }

  async waitForIdle(): Promise<void> {
    if (!this.running && !this.pendingRebuild && !this.debounceTimer) {
      return
    }
    return new Promise((resolve) => {
      this.drainWaiters.push(resolve)
    })
  }

  async stop(): Promise<void> {
    this.stopped = true
    this.pendingRebuild = false
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = undefined
    }
    if (this.activeChild && !this.activeChild.killed) {
      this.activeChild.kill()
    }
    if (!this.running) {
      this.notifyIdle()
      return
    }
    await this.waitForIdle()
  }

  private notifyIdle(): void {
    if (this.running || this.pendingRebuild || this.debounceTimer) return
    const waiters = this.drainWaiters.splice(0)
    for (const resolve of waiters) {
      resolve()
    }
  }

  private async drainLoop(): Promise<void> {
    if (this.running || this.stopped) {
      this.notifyIdle()
      return
    }

    this.running = true
    try {
      while (this.pendingRebuild && !this.stopped) {
        this.pendingRebuild = false
        const filePath = this.getComponentFilePath()
        const outputPath = this.getOutputPath()
        if (!fs.existsSync(filePath)) {
          continue
        }
        const result = await this.runSingleBuildProcess(filePath)
        if (this.stopped) break
        const relativeOutput = path
          .relative(this.projectDir, outputPath)
          .replaceAll("\\", "/")
        if (result.ok) {
          console.log(kleur.green(`Updated ${relativeOutput}`))
        } else {
          const detail = result.stderr.trim() || `exit code ${result.exitCode}`
          console.error(
            kleur.red(`Failed to write ${relativeOutput}: ${detail}`),
          )
        }
      }
    } finally {
      this.running = false
      this.notifyIdle()
    }
  }

  private runSingleBuildProcess(
    filePath: string,
  ): Promise<{ ok: boolean; exitCode: number | null; stderr: string }> {
    const cliMainPath = resolveCliMainPath()
    return new Promise((resolve) => {
      const child = spawn(
        process.execPath,
        [
          cliMainPath,
          "build",
          filePath,
          "--ignore-errors",
          "--ignore-warnings",
        ],
        {
          cwd: this.projectDir,
          env: getChildBuildEnv(),
          stdio: ["ignore", "pipe", "pipe"],
        },
      )
      this.activeChild = child

      let stderr = ""
      child.stdout?.on("data", () => {
        // Consume stdout so pipe buffers never stall on verbose builds
      })
      child.stderr?.on("data", (chunk: Buffer | string) => {
        stderr += chunk.toString()
      })

      let settled = false
      const finish = (ok: boolean, exitCode: number | null) => {
        if (settled) return
        settled = true
        if (this.activeChild === child) {
          this.activeChild = undefined
        }
        resolve({ ok, exitCode, stderr })
      }

      child.on("error", (error) => {
        stderr += error.message
        finish(false, null)
      })

      child.on("close", (code) => {
        finish(code === 0, code)
      })
    })
  }
}
