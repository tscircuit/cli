import { analyzeSchematicPlacement } from "@tscircuit/circuit-json-schematic-placement-analysis"
import type { PlatformConfig } from "@tscircuit/props"
import type { AnyCircuitElement, CircuitJson } from "circuit-json"
import type { Command } from "commander"
import { getCircuitJsonForCheck, resolveCheckInputFilePath } from "../shared"

export const getCheckSchematicPlacementResult = async (file?: string) => {
  const resolvedInputFilePath = await resolveCheckInputFilePath(file)
  const circuitJson = (await getCircuitJsonForCheck({
    filePath: resolvedInputFilePath,
    platformConfig: {
      pcbDisabled: true,
      routingDisabled: true,
      placementDrcChecksDisabled: true,
    } satisfies PlatformConfig,
    allowPrebuiltCircuitJson: true,
  })) as AnyCircuitElement[]

  const schematicPlacementAnalysis = analyzeSchematicPlacement(
    circuitJson as CircuitJson,
  )

  return {
    output: schematicPlacementAnalysis.getString(),
    hasIssues: schematicPlacementAnalysis.getIssues().length > 0,
  }
}

export const checkSchematicPlacement = async (file?: string) =>
  (await getCheckSchematicPlacementResult(file)).output

export const registerCheckSchematicPlacement = (program: Command) => {
  program.commands
    .find((c) => c.name() === "check")!
    .command("schematic-placement")
    .description("Analyze schematic component placement")
    .argument("[file]", "Path to the entry file")
    .action(async (file?: string) => {
      try {
        const { output, hasIssues } =
          await getCheckSchematicPlacementResult(file)
        console.log(output)
        if (hasIssues) process.exitCode = 1
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error))
        process.exit(1)
      }
    })
}
