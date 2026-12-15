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
import { selectDielectricFrequency } from "./select-dielectric-frequency"
import { stackupMaterials } from "./stackup-materials"

export const runPcbSpiceSimulation = async ({
  file,
  projectDir,
  circuitJson,
  output,
  baseDir,
}: {
  file: string
  projectDir: string
  circuitJson: CircuitJson
  output?: string
  baseDir: string
}) => {
  const circuit = selectDielectricFrequency(circuitJson)
  const materials = stackupMaterials(circuit)
  const name = relative(projectDir, resolve(file))
    .replace(/(?:\.(?:board|circuit))?\.(?:[jt]sx?|json(?:\.gz)?)$/i, "")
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
        materials,
        // v0.1.60 validates physical layers as positive lengths. Bare surfaces
        // have no layer and retain their explicit zero in materials.
        circuitJson: circuit.map((record) => {
          if (record.type !== "pcb_stackup" || materials.maskThicknessMm !== 0)
            return record
          return {
            ...record,
            layers: record.layers.filter(
              (layer) =>
                layer.layer_type !== "soldermask" || layer.thickness !== 0,
            ),
          }
        }),
        ibisSources: await loadIbisSources({
          circuitJson,
          baseDir,
          allowRemote: /\.[jt]sx?$/i.test(file),
        }),
      },
      context: { runSolver: createNativeSolver(), progress: console.log },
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
