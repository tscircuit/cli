import fs from "node:fs/promises"
import path from "node:path"
import { KicadFootprintToCircuitJsonConverter } from "kicad-to-circuit-json-preview"

export const loadKicadFootprint = async (inputPath: string) => {
  const converter = new KicadFootprintToCircuitJsonConverter()
  converter.addFile(
    path.basename(inputPath),
    await fs.readFile(inputPath, "utf-8"),
  )
  converter.runUntilFinished()
  return converter
}

export const convertKicadFootprintToCircuitJson = async (inputPath: string) =>
  (await loadKicadFootprint(inputPath)).getOutput()
