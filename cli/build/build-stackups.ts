import fs from "node:fs/promises"
import path from "node:path"
import type { BuildFileResult } from "./build-preview-images"
import { getStackups, renderStackups } from "lib/shared/render-stackups"

export const buildStackups = async ({
  builtFiles,
  stackup,
}: {
  builtFiles: BuildFileResult[]
  stackup?: string
}) => {
  let matched = false
  for (const build of builtFiles.filter((file) => file.ok)) {
    const circuitJson = JSON.parse(await fs.readFile(build.outputPath, "utf8"))
    if (
      stackup &&
      !getStackups(circuitJson).some(
        ({ board, fileName }) =>
          board.pcb_board_id === stackup || fileName === stackup,
      )
    )
      continue
    const stackups = await renderStackups(circuitJson, stackup)
    matched ||= stackups.length > 0
    const outputDir = path.join(path.dirname(build.outputPath), "stackups")
    if (stackups.length) await fs.mkdir(outputDir, { recursive: true })
    for (const { fileName, svg } of stackups) {
      const destination = path.join(outputDir, fileName)
      await fs.writeFile(destination, svg)
      console.log(`Written ${destination}`)
    }
  }
  if (stackup && !matched)
    throw new Error(`Stackup "${stackup}" not found in successful builds.`)
}
