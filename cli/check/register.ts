import { refreshFirmwareCompatibility } from "lib/shared/refresh-firmware-compatibility"
import type { Command } from "commander"
import {
  analyzeCircuitJson,
  formatCircuitJsonDiagnostics,
} from "lib/shared/circuit-json-diagnostics"
import { getCircuitJsonForCheck, resolveCheckInputFilePath } from "./shared"

export const check = async (file?: string) => {
  const resolvedInputFilePath = await resolveCheckInputFilePath(file)
  const circuitJson = await refreshFirmwareCompatibility(
    await getCircuitJsonForCheck({
      filePath: resolvedInputFilePath,
      platformConfig: {},
      allowPrebuiltCircuitJson: true,
    }),
  )

  const diagnostics = analyzeCircuitJson(circuitJson)
  return formatCircuitJsonDiagnostics(diagnostics)
}

export const registerCheck = (program: Command) => {
  program
    .command("check")
    .description("Partially build and validate circuit artifacts")
    .argument("[file]", "Path to the entry file")
    .action(async (file?: string) => {
      try {
        console.log(await check(file))
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error))
        process.exit(1)
      }
    })
}
