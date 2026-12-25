import { convertCircuitJsonToPcbSvg } from "lib/shared/render-pcb-svg"
import fs from "node:fs"
import path from "node:path"
import type { AnyCircuitElement } from "circuit-json"
import { render3dThumbnail } from "lib/shared/render-3d-thumbnail"
import { convertCircuitJsonToSchematicSvg } from "circuit-to-svg"
import type { PcbSnapshotSettings } from "lib/project-config/project-config-schema"
import { convertSvgToPngBuffer } from "lib/shared/convert-svg-to-png"
import type { BuildImageFormatSelection } from "./image-format-selection"
import {
  writeSimulationSvgAssetsFromCircuitJson,
  writeDiagramSvgAssetsFromCircuitJson,
} from "./worker-output-generators"

export interface BuildFileResult {
  sourcePath: string
  outputPath: string
  ok: boolean
}

const generatePreviewAssets = async ({
  build,
  outputDir,
  distDir,
  imageFormats,
  pcbSnapshotSettings,
  skipExisting,
  requirePcbBoard,
}: {
  build: BuildFileResult
  outputDir: string
  distDir: string
  imageFormats: BuildImageFormatSelection
  pcbSnapshotSettings?: PcbSnapshotSettings
  skipExisting?: boolean
  requirePcbBoard?: boolean
}) => {
  const prefixRelative = path.relative(distDir, outputDir) || "."
  const prefix = prefixRelative === "." ? "" : `[${prefixRelative}] `

  let circuitJson: AnyCircuitElement[]
  try {
    const circuitJsonRaw = fs.readFileSync(build.outputPath, "utf-8")
    circuitJson = JSON.parse(circuitJsonRaw)
  } catch (error) {
    console.error(`${prefix}Failed to read circuit JSON:`, error)
    return
  }

  // Diagnostic-only JSON and standalone components have no board to render.
  if (
    requirePcbBoard &&
    (!Array.isArray(circuitJson) ||
      !circuitJson.some((e) => e?.type === "pcb_board"))
  ) {
    return
  }

  fs.mkdirSync(outputDir, { recursive: true })
  const hasSchematic = circuitJson.some((e) =>
    e?.type?.startsWith("schematic_"),
  )
  if (!hasSchematic) {
    if (imageFormats.schematicSvgs)
      fs.rmSync(path.join(outputDir, "schematic.svg"), { force: true })
    if (imageFormats.schematicPngs)
      fs.rmSync(path.join(outputDir, "schematic.png"), { force: true })
  }

  if (imageFormats.pcbSvgs) {
    try {
      console.log(`${prefix}Generating PCB SVG...`)
      const pcbSvg = convertCircuitJsonToPcbSvg(
        circuitJson,
        pcbSnapshotSettings,
      )
      fs.writeFileSync(path.join(outputDir, "pcb.svg"), pcbSvg, "utf-8")
      console.log(`${prefix}Written pcb.svg`)
    } catch (error) {
      console.error(`${prefix}Failed to generate PCB SVG:`, error)
    }
  }

  if (imageFormats.pcbPngs) {
    try {
      console.log(`${prefix}Generating PCB PNG...`)
      const pcbSvg = convertCircuitJsonToPcbSvg(
        circuitJson,
        pcbSnapshotSettings,
      )
      fs.writeFileSync(
        path.join(outputDir, "pcb.png"),
        await convertSvgToPngBuffer(pcbSvg),
      )
      console.log(`${prefix}Written pcb.png`)
    } catch (error) {
      console.error(`${prefix}Failed to generate PCB PNG:`, error)
    }
  }

  if (imageFormats.schematicSvgs && hasSchematic) {
    try {
      console.log(`${prefix}Generating schematic SVG...`)
      const schematicSvg = convertCircuitJsonToSchematicSvg(circuitJson)
      fs.writeFileSync(
        path.join(outputDir, "schematic.svg"),
        schematicSvg,
        "utf-8",
      )
      console.log(`${prefix}Written schematic.svg`)
    } catch (error) {
      console.error(`${prefix}Failed to generate schematic SVG:`, error)
    }
  }

  if (imageFormats.schematicPngs && hasSchematic) {
    try {
      console.log(`${prefix}Generating schematic PNG...`)
      const schematicSvg = convertCircuitJsonToSchematicSvg(circuitJson)
      fs.writeFileSync(
        path.join(outputDir, "schematic.png"),
        await convertSvgToPngBuffer(schematicSvg),
      )
      console.log(`${prefix}Written schematic.png`)
    } catch (error) {
      console.error(`${prefix}Failed to generate schematic PNG:`, error)
    }
  }

  if (imageFormats.simulationSvgs || imageFormats.simulationSchematicSvgs) {
    try {
      const wroteSimulationSvgs = writeSimulationSvgAssetsFromCircuitJson(
        circuitJson,
        outputDir,
        imageFormats,
      )
      if (wroteSimulationSvgs) {
        for (const fileName of wroteSimulationSvgs.simulationFileNames) {
          console.log(`${prefix}Written ${fileName}`)
        }
        for (const fileName of wroteSimulationSvgs.schematicSimulationFileNames) {
          console.log(`${prefix}Written ${fileName}`)
        }
      }
    } catch (error) {
      console.error(`${prefix}Failed to generate simulation SVGs:`, error)
    }
  }

  if (imageFormats.systemSvgs || imageFormats.assemblySvgs) {
    try {
      for (const fileName of await writeDiagramSvgAssetsFromCircuitJson(
        circuitJson,
        outputDir,
        imageFormats,
      )) {
        console.log(`${prefix}Written ${fileName}`)
      }
    } catch (error) {
      console.error(`${prefix}Failed to generate diagram SVGs:`, error)
    }
  }

  if (imageFormats.threeDPngs) {
    const outputPath = path.join(outputDir, "3d.png")
    if (skipExisting && fs.existsSync(outputPath)) return

    try {
      console.log(`${prefix}Generating 3D PNG...`)
      const pngBuffer = await render3dThumbnail(circuitJson)
      fs.writeFileSync(outputPath, Buffer.from(pngBuffer))
      console.log(`${prefix}Written 3d.png`)
    } catch (error) {
      console.error(`${prefix}Failed to generate 3D PNG:`, error)
    }
  }
}

export const buildPreviewImages = async ({
  builtFiles,
  distDir,
  mainEntrypoint,
  previewComponentPath,
  allImages,
  imageFormats,
  pcbSnapshotSettings,
  skipExisting,
  requirePcbBoard,
}: {
  builtFiles: BuildFileResult[]
  distDir: string
  mainEntrypoint?: string
  previewComponentPath?: string
  allImages?: boolean
  imageFormats: BuildImageFormatSelection
  pcbSnapshotSettings?: PcbSnapshotSettings
  skipExisting?: boolean
  requirePcbBoard?: boolean
}) => {
  const successfulBuilds = builtFiles.filter((file) => file.ok)
  // previewComponentPath takes precedence over mainEntrypoint for preview images
  const previewEntrypoint = previewComponentPath || mainEntrypoint
  const resolvedPreviewEntrypoint = previewEntrypoint
    ? path.resolve(previewEntrypoint)
    : undefined

  if (allImages) {
    if (successfulBuilds.length === 0) {
      console.warn(
        "No successful build output available for preview image generation.",
      )
      return
    }

    for (const build of successfulBuilds) {
      const outputDir = path.dirname(build.outputPath)
      await generatePreviewAssets({
        build,
        outputDir,
        distDir,
        imageFormats,
        pcbSnapshotSettings,
        skipExisting,
        requirePcbBoard,
      })
    }
    return
  }

  const previewBuild = (() => {
    if (resolvedPreviewEntrypoint) {
      const match = successfulBuilds.find(
        (built) => path.resolve(built.sourcePath) === resolvedPreviewEntrypoint,
      )
      if (match) return match
    }
    return successfulBuilds[0]
  })()

  if (!previewBuild) {
    console.warn(
      "No successful build output available for preview image generation.",
    )
    return
  }

  await generatePreviewAssets({
    build: previewBuild,
    outputDir: path.dirname(previewBuild.outputPath),
    pcbSnapshotSettings,
    distDir,
    imageFormats,
    skipExisting,
    requirePcbBoard,
  })
}
