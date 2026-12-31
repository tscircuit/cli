import { execSync } from "node:child_process"
import kleur from "kleur"
import { loadRuntimeProjectConfig } from "lib/project-config"
import { installProjectDependencies } from "lib/shared/install-project-dependencies"
import type { PcbRenderCliOptions } from "lib/shared/pcb-render-options"
import type { PcbXRayCliOptions } from "lib/shared/pcb-x-ray-options"

export interface BuildCommandOptions
  extends PcbXRayCliOptions,
    PcbRenderCliOptions {
  layer?: "top" | "bottom"
  ignoreErrors?: boolean
  ignoreWarnings?: boolean
  ignoreNetlistDrc?: boolean
  ignorePinSpecificationDrc?: boolean
  ignorePlacementDrc?: boolean
  ignoreRoutingDrc?: boolean
  disablePcb?: boolean
  routingDisabled?: boolean
  disablePartsEngine?: boolean
  ignoreConfig?: boolean
  ci?: boolean
  site?: boolean
  bundleJscdn?: boolean
  jscdnBaseUrl?: string
  transpile?: boolean
  previewImages?: boolean
  allImages?: boolean
  kicadProject?: boolean
  kicadProjectZip?: boolean
  kicadLibrary?: boolean
  kicadLibraryName?: string
  kicadPcm?: boolean
  previewGltf?: boolean
  drawings?: boolean
  drawing?: string
  glbs?: boolean
  step?: boolean
  routingHistory?: boolean
  profile?: boolean
  autorouterThreads?: number
  autorouterDebug?: boolean
  autorouterPhase?: string
  autorouterTimeout?: string
  autorouterDebugDir?: string
  autorouterDumpSrj?: string | boolean
  solverDebug?: boolean
  solverDebugDir?: string
  useCdnJavascript?: boolean
  concurrency?: string
  injectProps?: string
  injectPropsFile?: string
  pngs?: boolean
  svgs?: boolean
  pcbSvgs?: boolean
  pcbPng?: boolean
  schematicPng?: boolean
  schematicSvgs?: boolean
  systemSvgs?: boolean
  assemblySvgs?: boolean
  simulationSvgs?: boolean
  simulationSchematicSvgs?: boolean
  "3d"?: boolean
  "3dPng"?: boolean
  pcbOnly?: boolean
  schematicOnly?: boolean
  showCourtyards?: boolean
}

const runCommand = (command: string, cwd: string) => {
  console.log(kleur.cyan(`Running: ${command}`))
  execSync(command, {
    stdio: "inherit",
    cwd,
    env: { ...process.env, TSCIRCUIT_INSIDE_BUILD_COMMAND: "1" },
  })
}

export const applyCiBuildOptions = async ({
  projectDir,
  options,
}: {
  projectDir: string
  options?: BuildCommandOptions
}): Promise<{
  resolvedOptions?: BuildCommandOptions
  handled: boolean
}> => {
  if (!options?.ci) {
    return { resolvedOptions: options, handled: false }
  }

  const projectConfig = await loadRuntimeProjectConfig(projectDir)

  // Check if we're already inside a buildCommand execution to prevent infinite recursion
  const insideBuildCommand = process.env.TSCIRCUIT_INSIDE_BUILD_COMMAND === "1"

  await installProjectDependencies({
    cwd: projectDir,
    skipTscircuitPackage: projectConfig?.alwaysUseLatestTscircuitOnCloud,
  })
  const prebuildCommand = projectConfig?.prebuildCommand?.trim()
  const buildCommand = projectConfig?.buildCommand?.trim()

  // Only run prebuildCommand and buildCommand if we're not already inside a buildCommand
  if (!insideBuildCommand) {
    if (prebuildCommand) {
      runCommand(prebuildCommand, projectDir)
    }

    if (buildCommand) {
      runCommand(buildCommand, projectDir)
      return { resolvedOptions: options, handled: true }
    }
  }

  return {
    resolvedOptions: {
      ...options,
      previewImages: options?.previewImages || true,
      transpile: options?.transpile || true,
      site: options?.site || true,
      useCdnJavascript: options?.useCdnJavascript || true,
      ignoreErrors: options?.ignoreErrors || true,
      kicadLibrary:
        options?.kicadLibrary ?? projectConfig?.build?.kicadLibrary ?? false,
      kicadPcm: options?.kicadPcm ?? projectConfig?.build?.kicadPcm ?? false,
    },
    handled: false,
  }
}
