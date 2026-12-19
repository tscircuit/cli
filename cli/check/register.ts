import type { AnyCircuitElement } from "circuit-json"
import type { Command } from "commander"
import {
  analyzeCircuitJson,
  formatCircuitJsonDiagnostics,
} from "lib/shared/circuit-json-diagnostics"
import { getCircuitJsonForCheck, resolveCheckInputFilePath } from "./shared"

export const check = async (file?: string, all = false) => {
  const resolvedInputFilePath = await resolveCheckInputFilePath(file)
  const circuitJson = (await getCircuitJsonForCheck({
    filePath: resolvedInputFilePath,
    platformConfig: {},
    allowPrebuiltCircuitJson: true,
  })) as AnyCircuitElement[]

  return formatCircuitJsonDiagnostics(analyzeCircuitJson(circuitJson), { all })
}

export const registerCheck = (program: Command) => {
  program
    .command("check")
    .description("Partially build and validate circuit artifacts")
    .argument("[file]", "Path to the entry file")
    .option("--all", "Show every circuit diagnostic")
    .action(async (file, options: { all?: boolean }) => {
      try {
        console.log(await check(file, options.all))
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error))
        process.exit(1)
      }
    })
}
