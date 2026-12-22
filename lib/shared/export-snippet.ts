import { renderDrawingPages, selectDrawingPages } from "./render-drawing-pages"
import { convertSvgToPngBuffer } from "./convert-svg-to-png"
import { convertCircuitJsonToPcbSvg } from "lib/shared/render-pcb-svg"
import fs from "node:fs"
import path from "node:path"
import { promisify } from "node:util"
import type { PlatformConfig } from "@tscircuit/props"
import type { AnyCircuitElement } from "circuit-json"
import {
  convertBomRowsToCsv,
  convertCircuitJsonToBomRows,
} from "circuit-json-to-bom-csv"
import { convertCircuitJsonToGerberFiles } from "circuit-json-to-gerber"
import { convertCircuitJsonToGltf } from "circuit-json-to-gltf"
import {
  CircuitJsonToKicadPcbConverter,
  CircuitJsonToKicadProConverter,
  CircuitJsonToKicadSchConverter,
  type KicadSchFile,
  resolveAndLoadKicad3dModelFiles,
} from "circuit-json-to-kicad"
import { convertCircuitJsonToPickAndPlaceCsv } from "circuit-json-to-pnp-csv"
import { convertCircuitJsonToReadableNetlist } from "circuit-json-to-readable-netlist"
import { circuitJsonToStep } from "circuit-json-to-step"
import { convertCircuitJsonToAssemblyStepFiles } from "./convert-circuit-json-to-assembly-step-files"
import { circuitJsonToFdmComponentBox } from "circuit-json-to-fdm-component-box"
import {
  convertCircuitJsonToAssemblySvg,
  convertCircuitJsonToStackedSchematicSheetsSvg,
} from "circuit-to-svg"
import { convertCircuitJsonToDsnString } from "dsn-converter"
import JSZip from "jszip"
import type { RootCircuit } from "tscircuit"
import type { PcbSnapshotSettings } from "lib/project-config/project-config-schema"
import { generateCircuitJson } from "lib/shared/generate-circuit-json"
import { getCircuitJsonToGltfOptions } from "lib/shared/get-circuit-json-to-gltf-options"
import { getOrGenerateCircuitJson } from "lib/shared/get-or-generate-circuit-json"
import { getPlatformConfigWithCliDefaults } from "lib/shared/get-platform-config-with-cli-defaults"
import { loadLocalStepModelFsMap } from "lib/shared/load-local-step-model-fs-map"
import { mergePlatformConfigs } from "lib/shared/platform-config-utils"
import { convertCircuitJsonToSchematicPdf } from "./convert-circuit-json-to-schematic-pdf"
import { convertModelUrlsToFileUrls } from "../../cli/build/convert-model-urls-to-file-urls"
import { convertToKicadLibrary } from "./convert-to-kicad-library"
import { importFromUserLand } from "./importFromUserLand"
import { isCircuitJsonFile } from "./is-circuit-json-file"
import { renderSystemSvg } from "./system-svg-assets"
import type { ExplosionVideoOptions } from "./explosion-video-options"

const writeFileAsync = promisify(fs.writeFile)

export const ALLOWED_EXPORT_FORMATS = [
  "json",
  "circuit-json",
  "drawing-svg",
  "system-svg",
  "schematic-svg",
  "schematic-pdf",
  "pcb-svg",
  "pcb-png",
  "gerbers",
  "readable-netlist",
  "gltf",
  "glb",
  "specctra-dsn",
  "kicad_sch",
  "kicad_pcb",
  "kicad_zip",
  "altium",
  "kicad-library",
  "srj",
  "step",
  "assembly-svg",
  "assembly-step",
  "component-box-3mf",
  "explosion-mp4",
] as const

export type ExportFormat = (typeof ALLOWED_EXPORT_FORMATS)[number]

const OUTPUT_EXTENSIONS: Record<ExportFormat, string> = {
  json: ".circuit.json",
  "circuit-json": ".circuit.json",
  "drawing-svg": "-drawing.svg",
  "system-svg": "-system.svg",
  "schematic-svg": "-schematic.svg",
  "schematic-pdf": "-schematic.pdf",
  "pcb-svg": "-pcb.svg",
  "pcb-png": "-pcb.png",
  "assembly-svg": "-assembly.svg",
  "assembly-step": "-assembly.zip",
  gerbers: "-gerbers.zip",
  "readable-netlist": "-readable.netlist",
  gltf: ".gltf",
  glb: ".glb",
  "specctra-dsn": ".dsn",
  kicad_sch: ".kicad_sch",
  kicad_pcb: ".kicad_pcb",
  kicad_zip: "-kicad.zip",
  altium: "-altium.zip",
  "kicad-library": "",
  srj: ".simple-route.json",
  step: ".step",
  "component-box-3mf": "-component-box.3mf",
  "explosion-mp4": "-explosion.mp4",
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

const unwrapSimpleRouteJson = (value: unknown) => {
  if (
    isRecord(value) &&
    isRecord(value.simpleRouteJson) &&
    ("connections" in value.simpleRouteJson ||
      "obstacles" in value.simpleRouteJson ||
      "bounds" in value.simpleRouteJson)
  ) {
    return value.simpleRouteJson
  }

  return value
}

type ExportOptions = {
  filePath: string
  format: ExportFormat
  drawing?: string
  systemPage?: string
  writeFile?: boolean
  outputPath?: string
  platformConfig?: PlatformConfig
  pcbSnapshotSettings?: PcbSnapshotSettings
  explosionVideoOptions?: Partial<ExplosionVideoOptions>
  onExit?: (code: number) => void
  onError?: (message: string) => void
  onSuccess: (data: {
    outputDestination: string
    outputContent: string | Buffer
  }) => void
}

export const exportSnippet = async ({
  filePath,
  format,
  drawing,
  systemPage,
  outputPath,
  platformConfig,
  pcbSnapshotSettings,
  explosionVideoOptions,
  writeFile = true,
  onExit = (code) => process.exit(code),
  onError = (message) => console.error(message),
  onSuccess = (result: unknown) => console.log(result),
}: ExportOptions) => {
  if (!ALLOWED_EXPORT_FORMATS.includes(format)) {
    onError(`Invalid format: ${format}`)
    return onExit(1)
  }

  const projectDir = path.dirname(filePath)
  const outputBaseName = path.basename(filePath).replace(/\.[^.]+$/, "")
  const outputFileName = `${outputBaseName}${OUTPUT_EXTENSIONS[format]}`
  let outputDestination =
    outputPath && path.isAbsolute(outputPath)
      ? outputPath
      : path.join(projectDir, outputPath ?? outputFileName)

  // Handle kicad-library separately - it doesn't need generateCircuitJson
  if (format === "kicad-library") {
    try {
      const result = await convertToKicadLibrary({
        filePath,
        libraryName: outputBaseName,
        outputDir: outputDestination,
      })
      if (writeFile) {
        onSuccess({ outputDestination: result.outputDir, outputContent: "" })
      }
      return onExit(0)
    } catch (err) {
      onError(`Error exporting KiCad library: ${err}`)
      return onExit(1)
    }
  }

  let circuitJson: AnyCircuitElement[]
  let srjSourceBoard: ReturnType<RootCircuit["_getBoard"]>

  if (isCircuitJsonFile(filePath)) {
    const rawCircuitJson = await fs.promises
      .readFile(filePath, "utf-8")
      .catch((err) => {
        onError(`Error reading circuit JSON file: ${err}`)
        return null
      })

    if (!rawCircuitJson) return onExit(1)

    try {
      const parsedCircuitJson = JSON.parse(rawCircuitJson)
      if (!Array.isArray(parsedCircuitJson)) {
        onError("Error parsing circuit JSON file: expected an array")
        return onExit(1)
      }
      circuitJson = parsedCircuitJson as AnyCircuitElement[]
    } catch (err) {
      onError(`Error parsing circuit JSON file: ${err}`)
      return onExit(1)
    }
  } else {
    const isJlcpcbFabricationExport = format === "gerbers"
    const isSrjExport = format === "srj"
    const fabricationPlatformConfig = isJlcpcbFabricationExport
      ? getPlatformConfigWithCliDefaults(
          mergePlatformConfigs(platformConfig, {
            enablePartOrientationAnalysis: true,
          }),
        )
      : platformConfig
    // A cached full build may already have routed the connections SRJ needs.
    const generateCircuitData =
      isJlcpcbFabricationExport || isSrjExport
        ? generateCircuitJson
        : getOrGenerateCircuitJson
    const circuitData = await generateCircuitData({
      filePath,
      saveToFile: format === "circuit-json",
      platformConfig: isSrjExport
        ? { ...platformConfig, routingDisabled: true }
        : fabricationPlatformConfig,
    }).catch((err) => {
      onError(`Error generating circuit JSON: ${err}`)
      return null
    })

    if (!circuitData) return onExit(1)
    circuitJson = circuitData.circuitJson
    if (
      isSrjExport &&
      !circuitJson.some(
        (element) =>
          element.type === "pcb_board" &&
          element.default_nominal_trace_width !== undefined,
      )
    ) {
      srjSourceBoard = circuitData.rootCircuit?._getBoard()
    }
  }

  let outputContent: string | Buffer
  let childSchematics: KicadSchFile[] = []

  switch (format) {
    case "explosion-mp4": {
      try {
        const { renderExplosionVideo } = await import(
          "./render-explosion-video"
        )
        outputContent = await renderExplosionVideo(
          circuitJson,
          explosionVideoOptions,
        )
      } catch (error) {
        onError(
          `Error exporting explosion video: ${error instanceof Error ? error.message : String(error)}`,
        )
        return onExit(1)
      }
      break
    }
    case "system-svg": {
      try {
        const pages = circuitJson.filter((e) => e.type === "system_block_page")
        const matches = systemPage
          ? pages.filter(
              (e) =>
                e.system_block_page_id === systemPage || e.name === systemPage,
            )
          : pages.slice(0, 1)
        if (matches.length > 1)
          throw new Error(
            `System page "${systemPage}" is ambiguous. Use a page ID.`,
          )
        const page = matches[0]
        if (!page)
          throw new Error(
            systemPage
              ? `System page "${systemPage}" not found.`
              : "No system pages found in this circuit.",
          )
        outputContent = await renderSystemSvg(
          circuitJson,
          page.system_block_page_id,
        )
      } catch (error) {
        onError(
          `Error exporting system diagram: ${error instanceof Error ? error.message : String(error)}`,
        )
        return onExit(1)
      }
      break
    }
    case "drawing-svg": {
      try {
        const pages = selectDrawingPages(circuitJson, drawing)
        if (pages.length !== 1) {
          onError(
            pages.length
              ? "Multiple drawing pages found. Select one with --drawing <name-or-filename>."
              : "No drawing pages found in this circuit.",
          )
          return onExit(1)
        }
        if (!outputPath)
          outputDestination = path.join(projectDir, pages[0]!.fileName)
        outputContent = (await renderDrawingPages(circuitJson, drawing))[0]!.svg
      } catch (error) {
        onError(
          `Error exporting drawing: ${error instanceof Error ? error.message : String(error)}`,
        )
        return onExit(1)
      }
      break
    }
    case "schematic-svg":
      outputContent = convertCircuitJsonToStackedSchematicSheetsSvg(circuitJson)
      break
    case "schematic-pdf":
      outputContent = await convertCircuitJsonToSchematicPdf(circuitJson)
      break
    case "pcb-svg":
    case "pcb-png":
      try {
        const svg = convertCircuitJsonToPcbSvg(circuitJson, pcbSnapshotSettings)
        outputContent =
          format === "pcb-png" ? Buffer.from(convertSvgToPngBuffer(svg)) : svg
      } catch (error) {
        onError(
          `Error rendering PCB image: ${error instanceof Error ? error.message : String(error)}`,
        )
        return onExit(1)
      }
      break
    case "specctra-dsn":
      outputContent = convertCircuitJsonToDsnString(circuitJson)
      break
    case "readable-netlist":
      outputContent = convertCircuitJsonToReadableNetlist(circuitJson)
      break
    case "gltf":
      outputContent = JSON.stringify(
        await convertCircuitJsonToGltf(
          convertModelUrlsToFileUrls(circuitJson),
          getCircuitJsonToGltfOptions({ format: "gltf" }),
        ),
        null,
        2,
      )
      break
    case "glb":
      outputContent = Buffer.from(
        (await convertCircuitJsonToGltf(
          convertModelUrlsToFileUrls(circuitJson),
          getCircuitJsonToGltfOptions({ format: "glb" }),
        )) as ArrayBuffer,
      )
      break
    case "srj":
      {
        const userLandTscircuit = await importFromUserLand("tscircuit")
        const simpleRouteJson = unwrapSimpleRouteJson(
          userLandTscircuit.getSimpleRouteJsonFromCircuitJson({
            circuitJson,
            // Fall back to the live board for older Core versions and nominalTraceWidth.
            nominalTraceWidth:
              srjSourceBoard?.getInheritedProperty("defaultTraceWidth") ??
              srjSourceBoard?.getInheritedProperty("nominalTraceWidth"),
          }),
        )
        outputContent = JSON.stringify(simpleRouteJson, null, 2)
      }
      break
    case "altium": {
      const { CircuitJsonToAltiumConverter } = await import(
        "circuit-json-to-altium"
      )
      const outputExtension = path.extname(outputDestination).toLowerCase()
      if (!["", ".zip", ".pcbdoc", ".schdoc"].includes(outputExtension)) {
        onError(
          `Altium export expects a .zip, .PcbDoc, or .SchDoc output path (received "${path.basename(outputDestination)}").`,
        )
        return onExit(1)
      }

      const converter = new CircuitJsonToAltiumConverter(circuitJson, {
        projectName: outputBaseName,
      })
      converter.runUntilFinished()
      if (outputExtension === ".pcbdoc") {
        outputContent = Buffer.from(converter.getOutput().pcb.content)
      } else if (outputExtension === ".schdoc") {
        const { schematics } = converter.getOutput()
        if (schematics.length !== 1) {
          onError(
            "Altium .SchDoc export requires exactly one schematic sheet; use a .zip output path to export the full project.",
          )
          return onExit(1)
        }
        outputContent = Buffer.from(schematics[0]!.content)
      } else {
        outputContent = Buffer.from(await converter.getOutputZip())
      }
      break
    }
    case "kicad_sch": {
      const converter = new CircuitJsonToKicadSchConverter(circuitJson)
      converter.runUntilFinished()
      // Reserve the requested root name so a matching sheet cannot link to itself.
      const [root, ...children] = converter.getOutputFiles({
        schematicFilename: path.basename(outputDestination),
      })
      outputContent = root.content
      childSchematics = children
      break
    }
    case "kicad_pcb": {
      const converter = new CircuitJsonToKicadPcbConverter(circuitJson)
      converter.runUntilFinished()
      outputContent = converter.getOutputString()
      break
    }
    case "kicad_zip": {
      const schConverter = new CircuitJsonToKicadSchConverter(circuitJson)
      schConverter.runUntilFinished()
      const pcbConverter = new CircuitJsonToKicadPcbConverter(circuitJson, {
        includeBuiltin3dModels: true,
        projectName: outputBaseName,
      })
      pcbConverter.runUntilFinished()
      const proConverter = new CircuitJsonToKicadProConverter(circuitJson, {
        projectName: outputBaseName,
        schematicFilename: `${outputBaseName}.kicad_sch`,
        pcbFilename: `${outputBaseName}.kicad_pcb`,
      })
      proConverter.runUntilFinished()

      const zip = new JSZip()
      const schematicFilename = `${outputBaseName}.kicad_sch`
      for (const schematicFile of schConverter.getOutputFiles({
        schematicFilename,
      })) {
        zip.file(schematicFile.filename, schematicFile.content)
      }
      zip.file(`${outputBaseName}.kicad_pcb`, pcbConverter.getOutputString())
      zip.file(`${outputBaseName}.kicad_pro`, proConverter.getOutputString())

      await resolveAndLoadKicad3dModelFiles({
        model3dSourcePaths: pcbConverter.getModel3dSourcePaths(),
        projectName: outputBaseName,
        fetch: platformConfig?.platformFetch ?? globalThis.fetch,
        readFile: (modelPath) =>
          fs.promises.readFile(path.resolve(projectDir, modelPath)),
        onModelFile: ({ outputPath, content }) => {
          zip.file(outputPath, content)
        },
        onError: ({ sourcePath }) => {
          console.warn(`Failed to load 3D model from ${sourcePath}`)
        },
      })

      outputContent = await zip.generateAsync({ type: "nodebuffer" })
      break
    }
    case "gerbers": {
      const zip = new JSZip()

      const gerberFiles = convertCircuitJsonToGerberFiles(circuitJson, {
        flip_y_axis: false,
      })
      for (const [fileName, fileContents] of Object.entries(gerberFiles)) {
        zip.file(fileName, fileContents)
      }

      const bomRows = await convertCircuitJsonToBomRows({ circuitJson })
      const bomCsv = await convertBomRowsToCsv(bomRows)
      zip.file("bom.csv", bomCsv)

      const pnpCsv = await convertCircuitJsonToPickAndPlaceCsv(circuitJson, {
        supplier: "jlcpcb",
      })
      zip.file("pick_and_place.csv", pnpCsv)

      outputContent = await zip.generateAsync({ type: "nodebuffer" })
      break
    }

    case "step":
      outputContent = await circuitJsonToStep(circuitJson, {
        exportMode: "pcb",
        includeComponents: true,
        includeExternalMeshes: true,
        fsMap: await loadLocalStepModelFsMap(circuitJson),
      })
      break
    case "assembly-svg":
      if (!circuitJson.some((e) => e.type === "pcb_board")) {
        onError(
          "No PCB board found for assembly SVG export. Use --format drawing-svg for assembly drawing pages.",
        )
        return onExit(1)
      }
      outputContent = convertCircuitJsonToAssemblySvg([...circuitJson])
      break
    case "assembly-step":
      try {
        const stepFiles =
          await convertCircuitJsonToAssemblyStepFiles(circuitJson)
        const zip = new JSZip()
        for (const [fileName, content] of Object.entries(stepFiles)) {
          zip.file(fileName, content)
        }
        outputContent = await zip.generateAsync({ type: "nodebuffer" })
      } catch (error) {
        onError(
          `Error exporting assembly STEP: ${error instanceof Error ? error.message : String(error)}`,
        )
        return onExit(1)
      }
      break
    case "component-box-3mf":
      outputContent = Buffer.from(
        // The converter's declarations use an older Circuit JSON union. Its
        // runtime reads component metadata and ignores other element types.
        await circuitJsonToFdmComponentBox(
          circuitJson as Parameters<typeof circuitJsonToFdmComponentBox>[0],
        ),
      )
      break
    default:
      outputContent = JSON.stringify(circuitJson, null, 2)
  }
  if (writeFile) {
    const createdSheets: string[] = []
    try {
      // Write linked sheets first. Only the root was explicitly chosen by the user.
      for (const { filename, content } of childSchematics) {
        const directory = path.resolve(path.dirname(outputDestination))
        const childPath = path.resolve(directory, filename)
        if (
          path.dirname(childPath) !== directory ||
          path.basename(childPath) !== filename
        ) {
          throw new Error(`Invalid KiCad sheet filename: ${filename}`)
        }
        const handle = await fs.promises.open(childPath, "wx")
        createdSheets.push(childPath)
        try {
          await handle.writeFile(content)
        } finally {
          await handle.close()
        }
      }
      await writeFileAsync(outputDestination, outputContent)
    } catch (err) {
      await Promise.allSettled(
        createdSheets.map((file) => fs.promises.unlink(file)),
      )
      const error = err as NodeJS.ErrnoException
      onError(
        error.code === "EEXIST" && childSchematics.length > 0
          ? `KiCad sheet already exists: ${error.path}. Choose an empty output directory.`
          : `Error writing file: ${err}`,
      )
      return onExit(1)
    }
  }

  onSuccess({
    outputDestination,
    outputContent,
  })

  onExit(0)
}
