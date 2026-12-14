import { refreshFirmwareCompatibility } from "lib/shared/refresh-firmware-compatibility"
import { getUnpopulatedSourceComponentIds } from "@tscircuit/circuit-json-util"
import { getPinConfigurationTargets } from "circuit-json-to-sysconfig"
import type { Command } from "commander"
import {
  analyzeCircuitJson,
  formatCircuitJsonDiagnostics,
} from "lib/shared/circuit-json-diagnostics"
import { getCircuitJsonForCheck, resolveCheckInputFilePath } from "../shared"

export async function getCheckFirmwareResult(file?: string) {
  const circuitJson = await refreshFirmwareCompatibility(
    await getCircuitJsonForCheck({
      filePath: await resolveCheckInputFilePath(file),
      allowPrebuiltCircuitJson: true,
      platformConfig: {
        pcbDisabled: true,
        schematicDisabled: true,
        routingDisabled: true,
        placementDrcChecksDisabled: true,
      },
    }),
  )
  const unpopulatedSourceComponentIds =
    getUnpopulatedSourceComponentIds(circuitJson)
  const requirementPins = circuitJson.filter(
    (elm) =>
      elm.type === "source_port" &&
      !unpopulatedSourceComponentIds.has(elm.source_component_id ?? "") &&
      (elm.is_software_control ||
        elm.firmware_control_mode !== undefined ||
        elm.controlled_power_pins?.length ||
        elm.requires_decoupling_capacitor ||
        elm.min_decoupling_capacitance !== undefined ||
        elm.max_decoupling_capacitance !== undefined),
  )
  const tiTargets = getPinConfigurationTargets(circuitJson)
  if (
    !requirementPins.length &&
    !tiTargets.length &&
    !circuitJson.some(
      (element) => element.type === "source_firmware_compatibility_error",
    )
  )
    throw new Error(
      "No active firmware hardware requirements or supported pin configurations were found. Compatibility is not verified. Load component metadata or declare mode-dependent requirements in pinAttributes.",
    )
  const diagnostics = analyzeCircuitJson(circuitJson)
  const errors = diagnostics.errors.filter(
    (issue) => issue.type === "source_firmware_compatibility_error",
  )
  return {
    output: `${formatCircuitJsonDiagnostics({ errors, warnings: [] })}\nFirmware requirement pins checked: ${requirementPins.length}\nTI pin configurations checked: ${tiTargets.length}`,
    hasErrors: errors.length > 0,
  }
}

export function registerCheckFirmware(program: Command) {
  program.commands
    .find((command) => command.name() === "check")!
    .command("firmware")
    .description(
      "Check component requirements and supported TI pin configurations",
    )
    .argument("[file]", "Path to the entry file or Circuit JSON")
    .action(async (file?: string) => {
      try {
        const { output, hasErrors } = await getCheckFirmwareResult(file)
        console.log(output)
        if (hasErrors) process.exitCode = 1
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error))
        process.exitCode = 1
      }
    })
}
