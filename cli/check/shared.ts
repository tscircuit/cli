import fs from "node:fs"
import path from "node:path"
import type { PlatformConfig } from "@tscircuit/props"
import type { AnyCircuitElement } from "circuit-json"
import type { AutorouterDiagnosticsOptions } from "lib/shared/autorouter-diagnostics"
import { getOrGenerateCircuitJson } from "lib/shared/get-or-generate-circuit-json"
import { getPlatformConfigWithCliDefaults } from "lib/shared/get-platform-config-with-cli-defaults"
import { getEntrypoint } from "lib/shared/get-entrypoint"
import { isCircuitJsonFile } from "lib/shared/is-circuit-json-file"
import { findCircuitProjectDir } from "lib/shared/circuit-json-build-cache"

export const resolveCheckInputFilePath = async (file?: string) => {
  if (file) {
    return path.isAbsolute(file) ? file : path.resolve(process.cwd(), file)
  }

  const entrypoint = await getEntrypoint({
    projectDir: process.cwd(),
  })

  if (!entrypoint) {
    throw new Error("No input file provided and no entrypoint found")
  }

  return entrypoint
}

type CheckInputOptions = {
  filePath: string
  platformConfig: PlatformConfig
  allowPrebuiltCircuitJson?: boolean
  autorouterDiagnostics?: AutorouterDiagnosticsOptions
}

export const loadCheckInput = async ({
  filePath,
  platformConfig,
  allowPrebuiltCircuitJson = false,
  autorouterDiagnostics,
}: CheckInputOptions): Promise<{
  circuitJson: AnyCircuitElement[]
  isPrebuilt: boolean
}> => {
  if (allowPrebuiltCircuitJson && isCircuitJsonFile(filePath)) {
    const parsedJson = JSON.parse(fs.readFileSync(filePath, "utf-8"))
    return {
      circuitJson: Array.isArray(parsedJson) ? parsedJson : [],
      isPrebuilt: true,
    }
  }

  const platformConfigWithCliDefaults = getPlatformConfigWithCliDefaults(
    platformConfig,
    {
      projectDir: findCircuitProjectDir(filePath),
    },
  )

  const { circuitJson, cacheHit } = await getOrGenerateCircuitJson({
    filePath,
    platformConfig: platformConfigWithCliDefaults,
    autorouterDiagnostics,
  })

  return {
    circuitJson: circuitJson as AnyCircuitElement[],
    isPrebuilt: cacheHit,
  }
}

export const getCircuitJsonForCheck = async (options: CheckInputOptions) =>
  (await loadCheckInput(options)).circuitJson
