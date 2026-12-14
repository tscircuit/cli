import { refreshFirmwareCompatibility } from "lib/shared/refresh-firmware-compatibility"
import { convertCircuitJsonToReadableNetlist } from "circuit-json-to-readable-netlist"
import { categorizeErrorOrWarning } from "@tscircuit/circuit-json-util"
import type { Command } from "commander"
import {
  analyzeCircuitJson,
  formatCircuitJsonDiagnostics,
} from "lib/shared/circuit-json-diagnostics"
import { getCircuitJsonForCheck, resolveCheckInputFilePath } from "../shared"

export const getCheckNetlistResult = async (file?: string) => {
  const circuitJson = await refreshFirmwareCompatibility(
    await getCircuitJsonForCheck({
      filePath: await resolveCheckInputFilePath(file),
      allowPrebuiltCircuitJson: true,
      platformConfig: {
        pcbDisabled: true,
        routingDisabled: true,
        placementDrcChecksDisabled: true,
      },
    }),
  )
  const diagnostics = analyzeCircuitJson(circuitJson)
  const errors = diagnostics.errors.filter(
    (issue) => categorizeErrorOrWarning(issue) === "netlist",
  )
  const warnings = diagnostics.warnings.filter(
    (issue) => categorizeErrorOrWarning(issue) === "netlist",
  )
  return {
    output: `${formatCircuitJsonDiagnostics({ errors, warnings })}\n\nReadable Netlist:\n${convertCircuitJsonToReadableNetlist(circuitJson)}`,
    hasErrors: errors.length > 0,
  }
}

export const checkNetlist = async (file?: string) =>
  (await getCheckNetlistResult(file)).output

export const registerCheckNetlist = (program: Command) => {
  program.commands
    .find((command) => command.name() === "check")!
    .command("netlist")
    .description("Partially build and validate the netlist")
    .argument("[file]", "Path to the entry file")
    .action(async (file?: string) => {
      try {
        const { output, hasErrors } = await getCheckNetlistResult(file)
        console.log(output)
        if (hasErrors) process.exitCode = 1
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error))
        process.exit(1)
      }
    })
}
