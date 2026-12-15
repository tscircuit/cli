import { source_firmware_compatibility_warning } from "circuit-json"
import { refreshFirmwareCompatibility } from "lib/shared/refresh-firmware-compatibility"
import { getUnpopulatedSourceComponentIds } from "@tscircuit/circuit-json-util"
import { getPinConfigurationTargets } from "circuit-json-to-sysconfig"
import type { Command } from "commander"
import {
  analyzeCircuitJson,
  formatCircuitJsonDiagnostics,
} from "lib/shared/circuit-json-diagnostics"
import { getCircuitJsonForCheck, resolveCheckInputFilePath } from "../shared"

export async function checkFirmware(file?: string) {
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
  const diagnostics = analyzeCircuitJson(circuitJson)
  const warnings = diagnostics.warnings.filter(
    (issue) => issue.type === "source_firmware_compatibility_warning",
  )
  if (!requirementPins.length && !tiTargets.length && !warnings.length) {
    warnings.push(
      source_firmware_compatibility_warning.parse({
        type: "source_firmware_compatibility_warning",
        rule: "configuration_incomplete",
        source_component_ids: [],
        source_port_ids: [],
        message:
          "No active firmware hardware requirements or supported pin configurations were found. Compatibility is not verified. Load component metadata or declare mode-dependent requirements in pinAttributes.",
      }),
    )
  }
  return `${formatCircuitJsonDiagnostics({ errors: [], warnings })}\nFirmware requirement pins checked: ${requirementPins.length}\nTI pin configurations checked: ${tiTargets.length}`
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
        console.log(await checkFirmware(file))
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error))
        process.exitCode = 1
      }
    })
}
