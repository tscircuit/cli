import fs from "node:fs"
import path from "node:path"
import JSZip from "jszip"
import type { PlatformConfig } from "@tscircuit/props"
import { type Command, InvalidArgumentError } from "commander"
import kleur from "kleur"
import { getCircuitJsonOutputDirName } from "lib/shared/circuit-json-build-cache"
import { loadRuntimeProjectConfig } from "lib/project-config"
import type { PcbSnapshotSettings } from "lib/project-config/project-config-schema"
import {
  addPcbRenderOptions,
  getPcbRenderSettings,
  hasPcbRenderCliOptions,
} from "lib/shared/pcb-render-options"
import {
  addPcbXRayOptions,
  getPcbXRaySettings,
} from "lib/shared/pcb-x-ray-options"
import {
  parseAutorouterDumpSrjMode,
  parseAutorouterPhaseName,
  parseAutorouterTimeout,
  type AutorouterDiagnosticsOptions,
} from "lib/shared/autorouter-diagnostics"
import type { SolverDiagnosticsOptions } from "lib/shared/solver-diagnostics"
import { convertToKicadLibrary } from "lib/shared/convert-to-kicad-library"
import { getEntrypoint } from "lib/shared/get-entrypoint"
import { mergePlatformConfigs } from "lib/shared/platform-config-utils"
import { copyJscdnFiles, getSiteJscdnDir } from "lib/shared/jscdn-directory"
import {
  type StaticBuildFileReference,
  getStaticIndexHtmlFile,
} from "lib/site/getStaticIndexHtmlFile"
import { resolveKicadLibraryName } from "lib/utils/resolve-kicad-library-name"
import { getRunFrameCdnUrl } from "../utils/get-runframe-cdn-url"
import { validateMainInDist } from "../utils/validate-main-in-dist"
import { type BuildCommandOptions, applyCiBuildOptions } from "./build-ci"
import { buildFile } from "./build-file"
import { buildDrawings } from "./build-drawings"
import { buildGlbs } from "./build-glbs"
import { buildKicadPcm } from "./build-kicad-pcm"
import { buildStepFiles } from "./build-step-files"
import { buildPreviewGltf } from "./build-preview-gltf"
import { buildRoutingHistory } from "./build-routing-history"
import type { BuildFileResult } from "./build-preview-images"
import { buildPreviewImages } from "./build-preview-images"
import {
  type DrcIgnoreCounts,
  formatIgnoredDrcCounts,
} from "./drc-diagnostic-filter"
import { generateKicadProject } from "./generate-kicad-project"
import type { GeneratedKicadProject } from "./generate-kicad-project"
import {
  BuildNoMatchingFilesError,
  getBuildEntrypoints,
} from "./get-build-entrypoints"
import {
  hasAnyImageFormatSelected,
  resolveImageFormatSelection,
  SITE_IMAGE_FORMAT_SELECTION,
} from "./image-format-selection"
import { resolveBuildOptions } from "./resolve-build-options"
import { transpileFile } from "./transpile"
import { exitBuild } from "./utils/exit-build"
import { readTscircuitBrowserBundle } from "lib/shared/read-tscircuit-browser-bundle"
import { buildFilesWithWorkerPool } from "./worker-pool"
import type { BuildJobResult } from "./worker-types"

// @ts-ignore
import runFrameStandaloneBundleContent from "@tscircuit/runframe/standalone" with {
  type: "text",
}

const normalizeRelativePath = (projectDir: string, targetPath: string) =>
  path.relative(projectDir, targetPath).split(path.sep).join("/")

const parseInjectedProps = ({
  injectProps,
  injectPropsFile,
  projectDir,
}: {
  injectProps?: string
  injectPropsFile?: string
  projectDir: string
}): Record<string, unknown> | undefined => {
  if (injectProps && injectPropsFile) {
    throw new Error(
      "Cannot use --inject-props and --inject-props-file together",
    )
  }

  const rawProps = (() => {
    if (injectPropsFile) {
      const resolvedPropsPath = path.resolve(projectDir, injectPropsFile)
      return fs.readFileSync(resolvedPropsPath, "utf-8")
    }

    return injectProps
  })()

  if (!rawProps) {
    return undefined
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawProps)
  } catch (error) {
    throw new Error(
      `Failed to parse injected props JSON: ${error instanceof Error ? error.message : String(error)}`,
    )
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Injected props must be a JSON object")
  }

  return parsed as Record<string, unknown>
}

export const registerBuild = (program: Command) => {
  addPcbRenderOptions(addPcbXRayOptions(program.command("build")), {
    includeDimensions: true,
  })
    .description("Run tscircuit eval and output circuit json")
    .argument("[file]", "Path to the entry file")
    .option(
      "--ci",
      "Run install and optional prebuild/build commands (or default CI build)",
    )
    .option("--ignore-errors", "Do not exit with code 1 on errors")
    .option("--ignore-warnings", "Do not log warnings")
    .option("--ignore-netlist-drc", "Ignore netlist DRC errors/warnings")
    .option(
      "--ignore-pin-specification-drc",
      "Ignore pin-specification DRC errors/warnings",
    )
    .option("--ignore-placement-drc", "Ignore placement DRC errors/warnings")
    .option("--ignore-routing-drc", "Ignore routing DRC errors/warnings")
    .option("--ignore-config", "Ignore options from tscircuit.config.json")
    .option("--disable-pcb", "Disable PCB outputs")
    .option(
      "--autorouter-threads <count>",
      "Number of solver workers for supported local autorouters (1 runs inline)",
      (value) => {
        const count = Number(value)
        if (!Number.isSafeInteger(count) || count < 1) {
          throw new InvalidArgumentError(
            "Expected a positive integer worker count",
          )
        }
        return count
      },
    )
    .option("--routing-disabled", "Disable routing during circuit generation")
    .option("--disable-parts-engine", "Disable the parts engine")
    .option("--site", "Generate a static site in the dist directory")
    .option(
      "--bundle-jscdn",
      "Copy TSCIRCUIT_JSCDN_DIR into dist/jscdn (requires --site)",
    )
    .option(
      "--jscdn-base-url <url>",
      "Set the JS CDN base URL for dynamic imports in the generated site",
    )
    .option("--transpile", "Transpile the entry file to JavaScript")
    .option("--preview-images", "Generate preview images in the dist directory")
    .option(
      "--all-images",
      "Generate preview images for every successful build output",
    )
    .option("--pngs", "Generate PNG outputs during build generation")
    .option("--pcb-png", "Generate PCB PNG outputs during build generation")
    .option(
      "--schematic-png",
      "Generate schematic PNG outputs during build generation",
    )
    .option("--svgs", "Generate SVG outputs during build generation")
    .option("--pcb-svgs", "Generate PCB SVG outputs during build generation")
    .option(
      "--system-svgs",
      "Generate system diagram SVG outputs during build generation",
    )
    .option(
      "--assembly-svgs",
      "Generate assembly SVG outputs during build generation",
    )
    .option(
      "--schematic-svgs",
      "Generate schematic SVG outputs during build generation",
    )
    .option(
      "--simulation-svgs",
      "Generate simulation graph SVG outputs during build generation",
    )
    .option(
      "--simulation-schematic-svgs",
      "Generate schematic simulation SVG outputs during build generation",
    )
    .option("--3d-png", "Generate 3D PNG outputs during build generation")
    .option("--3d", "Generate 3D PNG outputs during build generation")
    .option(
      "--pcb-only",
      "Generate only PCB SVG outputs during build generation",
    )
    .option(
      "--schematic-only",
      "Generate only schematic SVG outputs during build generation",
    )
    .option(
      "--kicad-project",
      "Generate KiCad project directories for each successful build output",
    )
    .option(
      "--kicad-project-zip",
      "Generate a zipped KiCad project for each successful build output",
    )
    .option("--kicad-library", "Generate KiCad library in dist/kicad-library")
    .option(
      "--kicad-library-name <name>",
      "Specify the name of the KiCad library",
    )
    .option(
      "--preview-gltf",
      "Generate a GLTF file from the preview entrypoint",
    )
    .option("--show-courtyards", "Show courtyard outlines in PCB SVG outputs")
    .option(
      "--layer <layer>",
      "PCB front layer for generated PCB images: top or bottom",
    )
    .option("--drawings", "Generate drawing SVGs for every successful build")
    .option(
      "--drawing <name-or-filename>",
      "Generate a drawing selected by name or SVG filename",
    )
    .option("--glbs", "Generate GLB 3D model files for every successful build")
    .option("--step", "Generate STEP 3D model files for every successful build")
    .option(
      "--routing-history",
      "Generate a routing-history.mp4 replaying the PCB from every previous build",
    )
    .option(
      "--profile",
      "Log per-circuit circuit.json generation time during build",
    )
    .option(
      "--autorouter-debug",
      "Log autorouting phases and write unrouted/per-phase PNG artifacts",
    )
    .option(
      "--autorouter-phase <name>",
      "Enable autorouting debugging through the named phase",
    )
    .option(
      "--autorouter-timeout <duration>",
      'Abort an autorouting phase after a duration, e.g. "120s" or "2m"',
    )
    .option(
      "--autorouter-debug-dir <path>",
      "Directory for autorouting debug artifacts (default: dist/autorouter-debug)",
    )
    .option(
      "--autorouter-dump-srj [mode]",
      'Dump SimpleRouteJson inputs/outputs: "all", "failed", or "phase:<index>" (default: failed)',
    )
    .option(
      "--solver-debug",
      "Write constructor inputs for every solver event emitted during the build",
    )
    .option(
      "--solver-debug-dir <path>",
      "Directory for solver input artifacts (default: dist/solver-debug)",
    )
    .option(
      "--kicad-pcm",
      "Generate KiCad PCM (Plugin and Content Manager) assets in dist/pcm",
    )
    .option(
      "--use-cdn-javascript",
      "Use CDN-hosted JavaScript instead of bundled standalone file for --site",
    )
    .option(
      "--concurrency <number>",
      "Number of files to build in parallel (default: 1)",
      "1",
    )
    .option(
      "--inject-props <json>",
      "Inject JSON props into the built file's default export",
    )
    .option(
      "--inject-props-file <path>",
      "Inject JSON props from a file into the built file's default export",
    )
    .action(async (file?: string, options?: BuildCommandOptions) => {
      try {
        const transpileExplicitlyRequested = options?.transpile === true
        // First, determine projectDir so we can run prebuild commands BEFORE scanning for files
        // This allows prebuild commands to generate files that will be included in the build
        const resolvedRoot = path.resolve(process.cwd())
        let projectDir: string
        if (file) {
          const resolved = path.resolve(resolvedRoot, file)
          if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
            projectDir = resolvedRoot
          } else {
            // Find project root by looking for package.json
            let currentDir = path.dirname(resolved)
            while (currentDir !== path.dirname(currentDir)) {
              if (fs.existsSync(path.join(currentDir, "package.json"))) {
                break
              }
              currentDir = path.dirname(currentDir)
            }
            // If no package.json found (we reached root), fall back to cwd
            projectDir = fs.existsSync(path.join(currentDir, "package.json"))
              ? currentDir
              : resolvedRoot
          }
        } else {
          projectDir = resolvedRoot
        }

        const projectConfig = await loadRuntimeProjectConfig(projectDir)

        const { options: optionsWithConfig, configAppliedOpts } =
          resolveBuildOptions({
            cliOptions: options,
            projectConfig,
          })

        const { resolvedOptions, handled } = await applyCiBuildOptions({
          projectDir,
          options: optionsWithConfig,
        })

        if (handled) {
          return
        }

        if (resolvedOptions?.bundleJscdn && !resolvedOptions?.site) {
          throw new Error("--bundle-jscdn requires --site")
        }
        const jscdnDir =
          resolvedOptions?.site &&
          (!resolvedOptions.useCdnJavascript || resolvedOptions.bundleJscdn)
            ? getSiteJscdnDir(resolvedOptions?.bundleJscdn)
            : undefined

        // When --kicad-project is used without a file argument and kicadProjectEntrypointPath is set,
        // use that as the file to build
        let fileOrDirForBuild = file
        if (
          !file &&
          resolvedOptions?.kicadProject &&
          projectConfig?.kicadProjectEntrypointPath
        ) {
          fileOrDirForBuild = projectConfig.kicadProjectEntrypointPath
        }

        const {
          circuitFiles,
          mainEntrypoint,
          previewComponentPath,
          siteDefaultComponentPath,
        } = await getBuildEntrypoints({
          fileOrDir: fileOrDirForBuild,
        })
        const isSingleCircuitCdnSite = Boolean(
          resolvedOptions?.site &&
            resolvedOptions.useCdnJavascript &&
            circuitFiles.length === 1,
        )

        const commandPlatformConfig: PlatformConfig | undefined = (() => {
          if (
            !resolvedOptions?.disablePcb &&
            !resolvedOptions?.routingDisabled &&
            resolvedOptions?.autorouterThreads === undefined &&
            !resolvedOptions?.disablePartsEngine &&
            !resolvedOptions?.ignorePlacementDrc
          ) {
            return
          }

          const config: PlatformConfig = {}
          if (resolvedOptions?.autorouterThreads !== undefined) {
            config.autorouterThreads = resolvedOptions.autorouterThreads
          }

          if (resolvedOptions?.disablePcb) {
            config.pcbDisabled = true
          }

          if (resolvedOptions?.routingDisabled) {
            config.routingDisabled = true
          }

          if (resolvedOptions?.disablePartsEngine) {
            config.partsEngineDisabled = true
          }

          // Placement DRC is not just a report: core skips autorouting for any
          // subcircuit that has a pcb_placement_error, so filtering the
          // diagnostics alone would still leave the board unrouted.
          if (resolvedOptions?.ignorePlacementDrc) {
            config.placementDrcChecksDisabled = true
          }

          return config
        })()

        const platformConfig = mergePlatformConfigs(
          projectConfig?.platformConfig,
          commandPlatformConfig,
        )

        const distDir = path.join(projectDir, "dist")
        fs.mkdirSync(distDir, { recursive: true })

        const autorouterTimeoutMs = resolvedOptions?.autorouterTimeout
          ? parseAutorouterTimeout(resolvedOptions.autorouterTimeout)
          : undefined
        const autorouterPhaseName =
          resolvedOptions?.autorouterPhase !== undefined
            ? parseAutorouterPhaseName(resolvedOptions.autorouterPhase)
            : undefined
        const autorouterDumpSrj = parseAutorouterDumpSrjMode(
          resolvedOptions?.autorouterDumpSrj,
        )
        const autorouterDebugDir = resolvedOptions?.autorouterDebugDir
          ? path.resolve(projectDir, resolvedOptions.autorouterDebugDir)
          : path.join(distDir, "autorouter-debug")
        const autorouterDiagnostics: AutorouterDiagnosticsOptions = {
          enabled:
            resolvedOptions?.autorouterDebug ||
            autorouterPhaseName !== undefined,
          phaseName: autorouterPhaseName,
          timeoutMs: autorouterTimeoutMs,
          debugDir: autorouterDebugDir,
          dumpSrj: autorouterDumpSrj,
          logOnError: true,
          longRunningLogThresholdMs: 10_000,
        }
        const solverDebugDir = resolvedOptions?.solverDebugDir
          ? path.resolve(projectDir, resolvedOptions.solverDebugDir)
          : path.join(distDir, "solver-debug")
        const getSolverDiagnostics = ({
          relativeEntrypoint,
          outputDirName,
          log,
        }: {
          relativeEntrypoint: string
          outputDirName: string
          log?: (message: string) => void
        }): SolverDiagnosticsOptions | undefined =>
          resolvedOptions?.solverDebug
            ? {
                enabled: true,
                outputPath: path.join(
                  solverDebugDir,
                  outputDirName,
                  "solver-inputs.json",
                ),
                entrypoint: relativeEntrypoint.split(path.sep).join("/"),
                log,
              }
            : undefined

        // Parse concurrency option
        const concurrencyValue = Math.max(
          1,
          Number.parseInt(resolvedOptions?.concurrency || "1", 10),
        )

        if (concurrencyValue > 1) {
          console.log(
            `Building ${circuitFiles.length} file(s) with concurrency ${concurrencyValue}...`,
          )
        } else {
          console.log(`Building ${circuitFiles.length} file(s)...`)
        }

        let hasErrors = false
        let hasFatalErrors = false
        const ignoredDrcByCategory: DrcIgnoreCounts = {
          netlist: 0,
          pin_specification: 0,
          placement: 0,
          routing: 0,
          source: 0,
          unknown: 0,
        }
        const staticFileReferences: StaticBuildFileReference[] = []

        const builtFiles: (BuildFileResult & { hasErrors?: boolean })[] = []
        const kicadProjects: Array<
          GeneratedKicadProject & { sourcePath: string }
        > = []
        const profileEntries: Array<{ filePath: string; durationMs: number }> =
          []

        const shouldGenerateKicadProject =
          resolvedOptions?.kicadProject ||
          resolvedOptions?.kicadProjectZip ||
          resolvedOptions?.kicadLibrary

        const injectedProps = parseInjectedProps({
          injectProps: resolvedOptions?.injectProps,
          injectPropsFile: resolvedOptions?.injectPropsFile,
          projectDir,
        })

        if (
          resolvedOptions?.layer &&
          !["top", "bottom"].includes(resolvedOptions.layer)
        ) {
          throw new Error("Unknown PCB layer. Valid layers: top, bottom")
        }

        const hasExplicitPcbImageRenderOpts = Boolean(
          resolvedOptions?.layer ||
            resolvedOptions?.xRayNet?.length ||
            resolvedOptions?.hiddenLayerOpacity !== undefined ||
            hasPcbRenderCliOptions(resolvedOptions ?? {}, {
              includeDimensions: true,
            }),
        )
        if (
          hasExplicitPcbImageRenderOpts &&
          (resolvedOptions?.disablePcb || resolvedOptions?.schematicOnly)
        ) {
          throw new Error(
            "PCB render options cannot be combined with --disable-pcb or --schematic-only",
          )
        }

        const pcbRenderSettings = getPcbRenderSettings(resolvedOptions ?? {}, {
          includeDimensions: true,
        })
        const pcbXRaySettings = getPcbXRaySettings(resolvedOptions ?? {})
        const pcbSnapshotSettings: PcbSnapshotSettings | undefined =
          projectConfig?.pcbSnapshotSettings ||
          resolvedOptions?.showCourtyards ||
          resolvedOptions?.layer ||
          Object.keys(pcbXRaySettings).length > 0 ||
          Object.keys(pcbRenderSettings).length > 0
            ? {
                ...projectConfig?.pcbSnapshotSettings,
                ...(resolvedOptions?.showCourtyards
                  ? { showCourtyards: true }
                  : {}),
                ...(resolvedOptions?.layer
                  ? { layer: resolvedOptions.layer }
                  : {}),
                ...pcbXRaySettings,
                ...pcbRenderSettings,
              }
            : undefined

        // Prepare build options for reuse
        const {
          selection: imageFormatSelection,
          hasExplicitSelection: hasExplicitImageFormatSelection,
        } = resolveImageFormatSelection(resolvedOptions)

        const buildOptions = {
          ignoreErrors: resolvedOptions?.ignoreErrors,
          ignoreWarnings: resolvedOptions?.ignoreWarnings,
          ignoreNetlistDrc: resolvedOptions?.ignoreNetlistDrc,
          ignorePinSpecificationDrc: resolvedOptions?.ignorePinSpecificationDrc,
          ignorePlacementDrc: resolvedOptions?.ignorePlacementDrc,
          ignoreRoutingDrc: resolvedOptions?.ignoreRoutingDrc,
          platformConfig,
          profile: resolvedOptions?.profile,
          injectedProps,
          generatePreviewAssets: false,
          imageFormats: imageFormatSelection,
          pcbSnapshotSettings,
        }

        const shouldGeneratePreviewImages = Boolean(
          (resolvedOptions?.previewImages ||
            resolvedOptions?.allImages ||
            hasExplicitImageFormatSelection) &&
            hasAnyImageFormatSelected(imageFormatSelection),
        )
        const shouldGenerateAllPreviewImages = Boolean(
          resolvedOptions?.allImages,
        )
        const shouldGenerateSite3dImages = Boolean(
          resolvedOptions?.site &&
            !isSingleCircuitCdnSite &&
            !(
              shouldGenerateAllPreviewImages && imageFormatSelection.threeDPngs
            ),
        )
        const shouldGeneratePreviewAssetsInWorker = Boolean(
          resolvedOptions?.ci &&
            concurrencyValue > 1 &&
            shouldGeneratePreviewImages,
        )
        buildOptions.generatePreviewAssets = shouldGeneratePreviewAssetsInWorker

        const previewEntrypointForWorker =
          previewComponentPath || mainEntrypoint
        const resolvedPreviewEntrypointForWorker = previewEntrypointForWorker
          ? path.resolve(previewEntrypointForWorker)
          : undefined

        // Helper function to process a single build result
        const processBuildResult = async (
          filePath: string,
          outputPath: string,
          buildOutcome: {
            ok: boolean
            circuitJson?: unknown[]
            hasErrors?: boolean
            ignoredDrcByCategory?: DrcIgnoreCounts
            isFatalError?: { errorType: string; message: string }
          },
        ) => {
          const relative = path.relative(projectDir, filePath)
          const outputDirName = getCircuitJsonOutputDirName(relative)

          builtFiles.push({
            sourcePath: filePath,
            outputPath,
            ok: buildOutcome.ok,
            hasErrors: buildOutcome.hasErrors,
          })

          if (buildOutcome.hasErrors) {
            hasErrors = true
          }
          if (buildOutcome.ignoredDrcByCategory) {
            ignoredDrcByCategory.netlist +=
              buildOutcome.ignoredDrcByCategory.netlist
            ignoredDrcByCategory.pin_specification +=
              buildOutcome.ignoredDrcByCategory.pin_specification
            ignoredDrcByCategory.placement +=
              buildOutcome.ignoredDrcByCategory.placement
            ignoredDrcByCategory.routing +=
              buildOutcome.ignoredDrcByCategory.routing
            ignoredDrcByCategory.unknown +=
              buildOutcome.ignoredDrcByCategory.unknown
          }

          if (!buildOutcome.ok) {
            hasErrors = true
            if (buildOutcome.isFatalError) {
              hasFatalErrors = true
              console.error(
                kleur.red(
                  `Fatal error [${buildOutcome.isFatalError.errorType}]: ${buildOutcome.isFatalError.message}`,
                ),
              )
            }
          } else if (resolvedOptions?.site) {
            const normalizedSourcePath = relative.split(path.sep).join("/")
            const relativeOutputPath = path.join(outputDirName, "circuit.json")
            const normalizedOutputPath = relativeOutputPath
              .split(path.sep)
              .join("/")
            staticFileReferences.push({
              filePath: normalizedSourcePath,
              fileStaticAssetUrl: `./${normalizedOutputPath}`,
            })
          }

          if (buildOutcome.ok && shouldGenerateKicadProject) {
            // Read circuit JSON from file if not provided (worker mode doesn't pass it through IPC)
            let circuitJson = buildOutcome.circuitJson
            if (!circuitJson && fs.existsSync(outputPath)) {
              circuitJson = JSON.parse(fs.readFileSync(outputPath, "utf-8"))
            }

            if (circuitJson) {
              const projectOutputDir = path.join(
                distDir,
                outputDirName,
                "kicad",
              )
              const projectName = path.basename(outputDirName)
              const shouldWriteKicadFiles = Boolean(
                resolvedOptions?.kicadProject ||
                  resolvedOptions?.kicadProjectZip,
              )
              const project = await generateKicadProject({
                circuitJson,
                outputDir: projectOutputDir,
                projectName,
                writeFiles: shouldWriteKicadFiles,
                platformConfig,
              })
              kicadProjects.push({
                ...project,
                sourcePath: filePath,
              })

              if (resolvedOptions?.kicadProjectZip && shouldWriteKicadFiles) {
                const zip = new JSZip()
                const addDirToZip = (dirPath: string, zipFolder: JSZip) => {
                  for (const entry of fs.readdirSync(dirPath)) {
                    const fullPath = path.join(dirPath, entry)
                    if (fs.statSync(fullPath).isDirectory()) {
                      addDirToZip(fullPath, zipFolder.folder(entry)!)
                    } else {
                      zipFolder.file(entry, fs.readFileSync(fullPath))
                    }
                  }
                }
                addDirToZip(projectOutputDir, zip)
                const zipBuffer = await zip.generateAsync({
                  type: "nodebuffer",
                })
                const zipPath = path.join(
                  distDir,
                  outputDirName,
                  `${projectName}-kicad.zip`,
                )
                fs.writeFileSync(zipPath, zipBuffer)
                console.log(
                  kleur.green(
                    `  KiCad zip: ${path.relative(process.cwd(), zipPath)}`,
                  ),
                )
                if (!resolvedOptions?.kicadProject) {
                  fs.rmSync(projectOutputDir, { recursive: true, force: true })
                }
              }
            }
          }
        }

        // Sequential build function (used when concurrency is 1)
        const buildSequentially = async () => {
          for (const filePath of circuitFiles) {
            const relative = path.relative(projectDir, filePath)
            console.log(`Building ${relative}...`)
            const outputDirName = getCircuitJsonOutputDirName(relative)
            const outputPath = path.join(distDir, outputDirName, "circuit.json")
            const startedAt = resolvedOptions?.profile ? performance.now() : 0
            const buildOutcome = await buildFile(
              filePath,
              outputPath,
              projectDir,
              {
                ...buildOptions,
                autorouterDiagnostics,
                solverDiagnostics: getSolverDiagnostics({
                  relativeEntrypoint: relative,
                  outputDirName,
                  log: (message) => console.log(kleur.cyan(message)),
                }),
              },
            )
            if (resolvedOptions?.profile) {
              const durationMs = performance.now() - startedAt
              profileEntries.push({ filePath: relative, durationMs })
              console.log(
                kleur.cyan(`[profile] ${relative}: ${durationMs.toFixed(1)}ms`),
              )
            }
            await processBuildResult(filePath, outputPath, buildOutcome)

            if (buildOutcome.isFatalError) {
              break
            }
          }
        }

        // Parallel build function (used when concurrency > 1)
        const buildWithWorkers = async () => {
          const filesToBuild = circuitFiles.map((filePath) => {
            const relative = path.relative(projectDir, filePath)
            const outputDirName = getCircuitJsonOutputDirName(relative)
            const outputPath = path.join(distDir, outputDirName, "circuit.json")
            const glbOutputPath = resolvedOptions?.glbs
              ? path.join(distDir, outputDirName, "3d.glb")
              : undefined
            const stepOutputPath = resolvedOptions?.step
              ? path.join(distDir, outputDirName, "3d.step")
              : undefined

            const generatePreviewAssets = (() => {
              if (!shouldGeneratePreviewAssetsInWorker) {
                return false
              }

              if (shouldGenerateAllPreviewImages) {
                return true
              }

              if (resolvedPreviewEntrypointForWorker) {
                return (
                  path.resolve(filePath) === resolvedPreviewEntrypointForWorker
                )
              }

              return filePath === circuitFiles[0]
            })()

            const previewOutputDir =
              shouldGeneratePreviewAssetsInWorker && generatePreviewAssets
                ? path.join(distDir, outputDirName)
                : undefined

            return {
              filePath,
              outputPath,
              glbOutputPath,
              stepOutputPath,
              previewOutputDir,
              solverDiagnostics: getSolverDiagnostics({
                relativeEntrypoint: relative,
                outputDirName,
              }),
              generatePreviewAssets,
            }
          })

          await buildFilesWithWorkerPool({
            files: filesToBuild,
            projectDir,
            concurrency: concurrencyValue,
            buildOptions: {
              ...buildOptions,
              platformConfig: commandPlatformConfig,
              autorouterDiagnostics,
            },
            workerJobTimeoutMs: projectConfig?.build?.workerTimeoutMs,
            stopOnFatal: true,
            onLog: (lines) => {
              for (const line of lines) {
                console.log(line)
              }
            },
            onJobComplete: async (result: BuildJobResult) => {
              const relative = path.relative(projectDir, result.filePath)
              if (result.ok) {
                if (result.hasErrors) {
                  console.log(
                    kleur.yellow(
                      `⚠ ${relative} (${result.errors.length} error(s))`,
                    ),
                  )
                } else {
                  console.log(kleur.green(`✓ ${relative}`))
                }
              } else {
                console.log(kleur.red(`✗ ${relative}`))
                for (const error of result.errors) {
                  console.error(kleur.red(`  ${error}`))
                }
              }

              if (
                resolvedOptions?.profile &&
                typeof result.durationMs === "number"
              ) {
                profileEntries.push({
                  filePath: relative,
                  durationMs: result.durationMs,
                })
                console.log(
                  kleur.cyan(
                    `[profile] ${relative}: ${result.durationMs.toFixed(1)}ms`,
                  ),
                )
              }

              // circuitJson is not passed through IPC - processBuildResult reads from file if needed
              await processBuildResult(result.filePath, result.outputPath, {
                ok: result.ok,
                hasErrors: result.hasErrors,
                ignoredDrcByCategory: result.ignoredDrcByCategory,
                isFatalError: result.isFatalError,
              })

              if (resolvedOptions?.glbs && result.ok) {
                const outputDir = path.dirname(result.outputPath)
                const prefixRelative = path.relative(distDir, outputDir) || "."
                const prefix =
                  prefixRelative === "." ? "" : `[${prefixRelative}] `

                if (result.glbOk) {
                  console.log(`${prefix}Written 3d.glb`)
                } else if (result.glbOutputPath && result.glbError) {
                  console.error(
                    `${prefix}Failed to generate GLB: ${result.glbError}`,
                  )
                }
              }

              if (resolvedOptions?.step && result.ok) {
                const outputDir = path.dirname(result.outputPath)
                const prefixRelative = path.relative(distDir, outputDir) || "."
                const prefix =
                  prefixRelative === "." ? "" : `[${prefixRelative}] `

                if (result.stepOk) {
                  console.log(`${prefix}Written 3d.step`)
                } else if (result.stepOutputPath && result.stepError) {
                  console.error(
                    `${prefix}Failed to generate STEP: ${result.stepError}`,
                  )
                }
              }
            },
          })
        }

        if (concurrencyValue > 1) {
          await buildWithWorkers()
        } else {
          await buildSequentially()
        }

        if (shouldGeneratePreviewImages) {
          if (shouldGeneratePreviewAssetsInWorker) {
            console.log(
              shouldGenerateAllPreviewImages
                ? "Generating preview images for all builds in worker threads..."
                : "Generating preview images in worker threads...",
            )
          } else {
            console.log(
              shouldGenerateAllPreviewImages
                ? "Generating preview images for all builds..."
                : "Generating preview images...",
            )
            await buildPreviewImages({
              builtFiles,
              distDir,
              mainEntrypoint,
              previewComponentPath,
              allImages: shouldGenerateAllPreviewImages,
              imageFormats: imageFormatSelection,
              pcbSnapshotSettings,
            })
          }
        }

        if (shouldGenerateSite3dImages) {
          console.log("Generating 3D preview images for all site builds...")
          await buildPreviewImages({
            builtFiles,
            distDir,
            mainEntrypoint,
            previewComponentPath,
            allImages: true,
            imageFormats: SITE_IMAGE_FORMAT_SELECTION,
            skipExisting: true,
          })
        }

        if (resolvedOptions?.drawings || resolvedOptions?.drawing) {
          await buildDrawings({ builtFiles, drawing: resolvedOptions.drawing })
        }

        if (resolvedOptions?.previewGltf) {
          console.log("Generating preview GLTF...")
          await buildPreviewGltf({
            builtFiles,
            distDir,
            mainEntrypoint,
            previewComponentPath,
          })
        }

        if (resolvedOptions?.glbs && concurrencyValue === 1) {
          console.log("Generating GLB models for all builds...")
          await buildGlbs({
            builtFiles,
            distDir,
          })
        }

        if (resolvedOptions?.step && concurrencyValue === 1) {
          console.log("Generating STEP models for all builds...")
          await buildStepFiles({
            builtFiles,
            distDir,
          })
        }

        if (resolvedOptions?.routingHistory) {
          console.log("Generating routing history video...")
          try {
            await buildRoutingHistory({ builtFiles, projectDir })
          } catch (err) {
            console.error(
              `Error generating routing history: ${err instanceof Error ? err.message : err}`,
            )
            if (!resolvedOptions?.ignoreErrors) {
              exitBuild(1, "routing-history generation failed")
            }
          }
        }

        if (resolvedOptions?.transpile) {
          const includeBoardPatterns =
            projectConfig?.includeBoardFiles?.filter((pattern) =>
              pattern.trim(),
            ) ?? []
          const hasConfiguredIncludeBoardFiles = includeBoardPatterns.length > 0

          validateMainInDist(projectDir, distDir)

          console.log("Transpiling entry file...")
          // For transpilation, we need to find the main library entrypoint
          // (not board files).
          const { mainEntrypoint: transpileEntrypoint } =
            await getBuildEntrypoints({
              fileOrDir: file,
              includeBoardFiles: false,
            })
          const resolvedFileArgPath = file
            ? path.resolve(projectDir, file)
            : undefined
          const fileArgIsDirectFile = Boolean(
            resolvedFileArgPath &&
              fs.existsSync(resolvedFileArgPath) &&
              fs.statSync(resolvedFileArgPath).isFile(),
          )
          const entryFile = fileArgIsDirectFile
            ? resolvedFileArgPath
            : transpileEntrypoint
          if (!entryFile) {
            if (
              hasConfiguredIncludeBoardFiles &&
              !transpileExplicitlyRequested
            ) {
              console.log(
                "Skipping transpilation because includeBoardFiles is configured and no library entrypoint was found.",
              )
            } else {
              console.error(
                "No entry file found for transpilation. Make sure you have a lib/index.ts or set mainEntrypoint in tscircuit.config.json",
              )
              exitBuild(1, "transpile entry file not found")
            }
          } else {
            const transpileSuccess = await transpileFile({
              input: entryFile,
              outputDir: distDir,
              projectDir,
            })
            if (!transpileSuccess) {
              console.error("Transpilation failed")
              exitBuild(1, "transpile command failed")
            }
          }
        }

        if (resolvedOptions?.site) {
          let standaloneScriptSrc = "./standalone.min.js"
          if (resolvedOptions.useCdnJavascript) {
            standaloneScriptSrc = await getRunFrameCdnUrl()
          } else {
            fs.writeFileSync(
              path.join(distDir, "standalone.min.js"),
              process.env.TSCIRCUIT_STANDALONE === "1"
                ? (readTscircuitBrowserBundle(import.meta.url) ??
                    runFrameStandaloneBundleContent)
                : runFrameStandaloneBundleContent,
            )
          }
          const pkgJsonPath = path.join(projectDir, "package.json")
          const packageName = fs.existsSync(pkgJsonPath)
            ? JSON.parse(fs.readFileSync(pkgJsonPath, "utf-8")).name
            : undefined
          const jscdnBaseUrl =
            resolvedOptions?.jscdnBaseUrl ?? (jscdnDir ? "./jscdn" : undefined)
          if (jscdnDir) {
            console.log("Copying prepared JS CDN packages into dist/jscdn...")
            await copyJscdnFiles(jscdnDir, path.join(distDir, "jscdn"))
          }
          const embeddedBuild = isSingleCircuitCdnSite
            ? builtFiles.find((build) => build.ok)
            : undefined
          const indexHtml = getStaticIndexHtmlFile({
            files: staticFileReferences,
            standaloneScriptSrc,
            embeddedCircuitJson: embeddedBuild
              ? JSON.parse(fs.readFileSync(embeddedBuild.outputPath, "utf-8"))
              : undefined,
            defaultMainComponentPath: siteDefaultComponentPath
              ? normalizeRelativePath(projectDir, siteDefaultComponentPath)
              : undefined,
            packageName: packageName || path.basename(projectDir),
            jscdnBaseUrl,
            extraRunFrameTabs: resolvedOptions?.ignoreConfig
              ? undefined
              : projectConfig?.extraRunFrameTabs,
          })
          fs.writeFileSync(path.join(distDir, "index.html"), indexHtml)
        }

        if (resolvedOptions?.kicadLibrary) {
          console.log("Generating KiCad library...")
          // Find the main library entrypoint for KiCad library generation
          const { mainEntrypoint: kicadEntrypoint } = await getBuildEntrypoints(
            {
              fileOrDir: file,
              includeBoardFiles: false,
            },
          )
          const entryFile =
            projectConfig?.kicadLibraryEntrypointPath != null
              ? await getEntrypoint({
                  filePath: projectConfig.kicadLibraryEntrypointPath,
                  projectDir,
                })
              : kicadEntrypoint
          if (!entryFile) {
            console.error(
              "No entry file found for KiCad library generation. Make sure you have a lib/index.ts or set mainEntrypoint/kicadLibraryEntrypointPath in tscircuit.config.json",
            )
            if (!resolvedOptions?.ignoreErrors) {
              exitBuild(1, "kicad-library entry file not found")
            }
          } else {
            const libraryName =
              resolvedOptions?.kicadLibraryName ||
              resolveKicadLibraryName({ projectDir })
            const kicadLibOutputDir = path.join(distDir, "kicad-library")
            try {
              await convertToKicadLibrary({
                filePath: entryFile,
                libraryName,
                outputDir: kicadLibOutputDir,
              })
              console.log(
                `  KiCad library generated at ${kleur.dim(path.relative(process.cwd(), kicadLibOutputDir))}`,
              )
            } catch (err) {
              console.error(
                `Error generating KiCad library: ${err instanceof Error ? err.message : err}`,
              )
              if (!resolvedOptions?.ignoreErrors) {
                exitBuild(1, "kicad-library generation failed")
              }
            }
          }
        }

        if (resolvedOptions?.kicadPcm) {
          console.log("Generating KiCad PCM assets...")
          const { mainEntrypoint: kicadEntrypoint } = await getBuildEntrypoints(
            {
              fileOrDir: file,
              includeBoardFiles: false,
            },
          )

          const entryFile =
            projectConfig?.kicadLibraryEntrypointPath != null
              ? await getEntrypoint({
                  filePath: projectConfig.kicadLibraryEntrypointPath,
                  projectDir,
                })
              : kicadEntrypoint

          if (!entryFile) {
            console.error(
              "No entry file found for KiCad PCM generation. Make sure you have a lib/index.ts or set mainEntrypoint/kicadLibraryEntrypointPath in tscircuit.config.json",
            )
            if (!resolvedOptions?.ignoreErrors) {
              exitBuild(1, "kicad-pcm entry file not found")
            }
          } else {
            try {
              await buildKicadPcm({
                entryFile,
                projectDir,
                distDir,
                kicadLibraryName: resolvedOptions?.kicadLibraryName,
              })
            } catch (err) {
              console.error(
                `Error generating KiCad PCM assets: ${err instanceof Error ? err.message : err}`,
              )
              if (!resolvedOptions?.ignoreErrors) {
                exitBuild(1, "kicad-pcm generation failed")
              }
            }
          }
        }

        // Report circuit errors only after all requested artifacts are generated.
        const shouldExitNonZero = hasErrors

        const successCount = builtFiles.filter(
          (f) => f.ok && !f.hasErrors,
        ).length
        const failCount = builtFiles.length - successCount
        const enabledOpts = [
          resolvedOptions?.site && "site",
          resolvedOptions?.transpile && "transpile",
          resolvedOptions?.ignoreNetlistDrc && "ignore-netlist-drc",
          resolvedOptions?.ignorePinSpecificationDrc &&
            "ignore-pin-specification-drc",
          resolvedOptions?.ignorePlacementDrc && "ignore-placement-drc",
          resolvedOptions?.ignoreRoutingDrc && "ignore-routing-drc",
          resolvedOptions?.previewImages && "preview-images",
          resolvedOptions?.allImages && "all-images",
          resolvedOptions?.pngs && "pngs",
          resolvedOptions?.pcbPng && "pcb-png",
          resolvedOptions?.schematicPng && "schematic-png",
          resolvedOptions?.svgs && "svgs",
          resolvedOptions?.pcbSvgs && "pcb-svgs",
          resolvedOptions?.systemSvgs && "system-svgs",
          resolvedOptions?.assemblySvgs && "assembly-svgs",
          resolvedOptions?.schematicSvgs && "schematic-svgs",
          resolvedOptions?.simulationSvgs && "simulation-svgs",
          resolvedOptions?.simulationSchematicSvgs &&
            "simulation-schematic-svgs",
          resolvedOptions?.["3dPng"] && "3d-png",
          resolvedOptions?.["3d"] && "3d",
          resolvedOptions?.pcbOnly && "pcb-only",
          resolvedOptions?.schematicOnly && "schematic-only",
          resolvedOptions?.drawings && "drawings",
          resolvedOptions?.drawing && `drawing=${resolvedOptions.drawing}`,
          resolvedOptions?.glbs && "glbs",
          resolvedOptions?.step && "step",
          resolvedOptions?.routingHistory && "routing-history",
          resolvedOptions?.kicadProject && "kicad-project",
          resolvedOptions?.kicadLibrary && "kicad-library",
          resolvedOptions?.kicadPcm && "kicad-pcm",
          resolvedOptions?.previewGltf && "preview-gltf",
          resolvedOptions?.profile && "profile",
          resolvedOptions?.autorouterDebug && "autorouter-debug",
          resolvedOptions?.autorouterPhase && "autorouter-phase",
          resolvedOptions?.autorouterTimeout && "autorouter-timeout",
          resolvedOptions?.autorouterDumpSrj && "autorouter-dump-srj",
          resolvedOptions?.solverDebug && "solver-debug",
        ].filter(Boolean) as string[]

        if (resolvedOptions?.profile && profileEntries.length > 0) {
          console.log("")
          console.log(kleur.bold("Profile Summary (slowest first)"))
          const sortedProfileEntries = [...profileEntries].sort(
            (a, b) => b.durationMs - a.durationMs,
          )
          for (const profileEntry of sortedProfileEntries) {
            console.log(
              `  ${kleur.cyan(`${profileEntry.durationMs.toFixed(1)}ms`)} ${profileEntry.filePath}`,
            )
          }
        }

        console.log("")
        console.log(kleur.bold("Build complete"))
        console.log(
          `  Circuits  ${kleur.green(`${successCount} passed`)}${failCount > 0 ? kleur.red(` ${failCount} failed`) : ""}`,
        )
        if (enabledOpts.length > 0) {
          console.log(`  Options   ${kleur.cyan(enabledOpts.join(", "))}`)
        }
        if (configAppliedOpts.length > 0) {
          console.log(
            `  Config    ${kleur.magenta(configAppliedOpts.join(", "))} ${kleur.dim("(from tscircuit.config.json)")}`,
          )
        }
        console.log(
          `  Output    ${kleur.dim(path.relative(process.cwd(), distDir) || "dist")}`,
        )
        const totalIgnoredDrc = Object.values(ignoredDrcByCategory).reduce(
          (sum, count) => sum + count,
          0,
        )
        if (totalIgnoredDrc > 0) {
          console.log(
            `  Ignored DRC ${kleur.yellow(`${totalIgnoredDrc}`)} ${kleur.dim(`(${formatIgnoredDrcCounts(ignoredDrcByCategory)})`)}`,
          )
        }
        console.log(
          hasErrors
            ? kleur.yellow("\n⚠ Build completed with errors")
            : kleur.green("\n✓ Done"),
        )
        if (shouldExitNonZero) {
          exitBuild(
            1,
            hasFatalErrors
              ? "fatal circuit build errors occurred"
              : "circuit build errors occurred",
          )
        }

        exitBuild(0, "build finished successfully")
      } catch (error) {
        if (error instanceof BuildNoMatchingFilesError) {
          console.error(error.message)
          exitBuild(1, "no matching build files found")
        }

        const message = error instanceof Error ? error.message : String(error)
        console.error(message)
        exitBuild(1, "unexpected exception")
      }
    })
}
