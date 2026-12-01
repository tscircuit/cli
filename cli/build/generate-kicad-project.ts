import fs from "node:fs"
import path from "node:path"
import type { PlatformConfig } from "@tscircuit/props"
import type { AnyCircuitElement } from "circuit-json"
import {
  CircuitJsonToKicadPcbConverter,
  CircuitJsonToKicadProConverter,
  CircuitJsonToKicadSchConverter,
  resolveAndLoadKicad3dModelFiles,
} from "circuit-json-to-kicad"
import { readLocalKicad3dModel } from "lib/shared/read-local-kicad-3d-model"

type GenerateKicadProjectOptions = {
  circuitJson: unknown[]
  outputDir: string
  projectName: string
  writeFiles: boolean
  platformConfig?: PlatformConfig
  baseDirs?: string[]
}

export type GeneratedKicadProject = {
  pcbContent: string
  schContent: string
  proContent: string
  outputDir: string
  projectName: string
}

export const generateKicadProject = async ({
  circuitJson,
  outputDir,
  projectName,
  writeFiles,
  platformConfig,
  baseDirs,
}: GenerateKicadProjectOptions): Promise<GeneratedKicadProject> => {
  const sanitizedProjectName =
    projectName.trim().length > 0 ? projectName.trim() : "project"
  const schematicFileName = `${sanitizedProjectName}.kicad_sch`
  const boardFileName = `${sanitizedProjectName}.kicad_pcb`
  const projectFileName = `${sanitizedProjectName}.kicad_pro`

  const schConverter = new CircuitJsonToKicadSchConverter(
    circuitJson as AnyCircuitElement[],
  )
  schConverter.runUntilFinished()
  const schematicFiles = schConverter.getOutputFiles({
    schematicFilename: schematicFileName,
  })
  const schContent = schematicFiles.find(
    (schematicFile) => schematicFile.filename === schematicFileName,
  )?.content
  if (schContent === undefined) {
    throw new Error(`Missing root KiCad schematic: ${schematicFileName}`)
  }

  const pcbConverter = new CircuitJsonToKicadPcbConverter(
    circuitJson as AnyCircuitElement[],
    { includeBuiltin3dModels: true, projectName: sanitizedProjectName },
  )
  pcbConverter.runUntilFinished()
  const pcbContent = pcbConverter.getOutputString()

  const proConverter = new CircuitJsonToKicadProConverter(
    circuitJson as AnyCircuitElement[],
    {
      projectName: sanitizedProjectName,
      schematicFilename: schematicFileName,
      pcbFilename: boardFileName,
    },
  )
  proConverter.runUntilFinished()
  const proContent = proConverter.getOutputString()

  if (writeFiles) {
    fs.mkdirSync(outputDir, { recursive: true })
    for (const schematicFile of schematicFiles) {
      fs.writeFileSync(
        path.join(outputDir, schematicFile.filename),
        schematicFile.content,
      )
    }
    fs.writeFileSync(path.join(outputDir, boardFileName), pcbContent)
    fs.writeFileSync(path.join(outputDir, projectFileName), proContent)

    await resolveAndLoadKicad3dModelFiles({
      model3dSourcePaths: pcbConverter.getModel3dSourcePaths(),
      projectName: sanitizedProjectName,
      fetch: platformConfig?.platformFetch ?? globalThis.fetch,
      readFile: (modelPath) => readLocalKicad3dModel(modelPath, { baseDirs }),
      onModelFile: ({ outputPath, content }) => {
        const outputFilePath = path.join(outputDir, outputPath)
        fs.mkdirSync(path.dirname(outputFilePath), { recursive: true })
        fs.writeFileSync(outputFilePath, content)
      },
      onError: ({ sourcePath }) => {
        console.warn(`Failed to load 3D model from ${sourcePath}`)
      },
    })
  }

  return {
    pcbContent,
    schContent,
    proContent,
    outputDir,
    projectName: sanitizedProjectName,
  }
}
