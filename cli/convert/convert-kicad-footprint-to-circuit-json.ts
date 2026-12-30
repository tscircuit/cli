import fs from "node:fs/promises"
import path from "node:path"
import type { AnyCircuitElement } from "circuit-json"
import { KicadFootprintToCircuitJsonConverter } from "kicad-to-circuit-json"

export const convertKicadFootprintToCircuitJson = async (inputPath: string) => {
  return convertKicadFootprintContent(
    inputPath,
    await fs.readFile(inputPath, "utf-8"),
  )
}

export const convertKicadFootprintContent = (
  inputPath: string,
  modContent: string,
) => {
  const converter = new KicadFootprintToCircuitJsonConverter()
  converter.addFile(path.basename(inputPath), modContent)
  converter.runUntilFinished()
  return converter.getOutput() as AnyCircuitElement[]
}
