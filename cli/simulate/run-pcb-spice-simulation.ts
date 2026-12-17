import { mkdir, rm, writeFile } from "node:fs/promises"
import { dirname, join, relative, resolve } from "node:path"
import {
  type CircuitJson,
  RoutedPipelineSolver,
} from "@tscircuit/signal-integrity-pipeline"
import {
  createNativeSolver,
  loadIbisSources,
} from "@tscircuit/signal-integrity-pipeline/node"

export const runPcbSpiceSimulation = async ({
  file,
  projectDir,
  circuitJson,
  output,
  workers,
}: {
  file: string
  projectDir: string
  circuitJson: CircuitJson
  output?: string
  workers?: number
}) => {
  const source = relative(projectDir, resolve(file))
  const suffix =
    [".board.tsx", ".circuit.tsx"].find((ending) =>
      source.toLowerCase().endsWith(ending),
    ) ?? ".tsx"
  const name = source
    .slice(0, -suffix.length)
    .replace(/[^a-z0-9_-]+/gi, "-")
    .slice(0, 120)
  const outputDir = resolve(
    output ??
      join(
        projectDir,
        ".tscircuit",
        `simulation-${name || "circuit"}-${Date.now()}`,
      ),
  )
  await mkdir(dirname(outputDir), { recursive: true })
  try {
    await mkdir(outputDir)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
    throw new Error(`Use a fresh output directory: ${outputDir}`)
  }
  try {
    const solver = new RoutedPipelineSolver({
      input: {
        ibisCorner: "typical",
        supplyImpedance: "ideal",
        circuitJson,
        ibisSources: await loadIbisSources({
          circuitJson,
          baseDir: projectDir,
          allowRemote: true,
        }),
      },
      context: {
        runSolver: createNativeSolver({ maxConcurrentRuns: workers }),
        progress: console.log,
      },
    })
    await solver.solveAsync()
    for (const [path, contents] of Object.entries(solver.getOutput().files)) {
      const target = join(outputDir, path)
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, contents)
    }
  } catch (error) {
    await rm(outputDir, { recursive: true, force: true })
    throw error
  }
  console.log(`Simulation results written to ${outputDir}`)
}
