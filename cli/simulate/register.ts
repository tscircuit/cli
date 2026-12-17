import {
  Diagnostic,
  pcbSimulationInput,
} from "@tscircuit/signal-integrity-pipeline"
import { type Command, InvalidArgumentError } from "commander"
import { runSimulation } from "lib/eecircuit-engine/run-simulation"
import { resultToTable } from "lib/shared/result-to-table"
import { getSpiceWithPaddedSim } from "lib/shared/get-spice-with-sim"
import type { PlatformConfig } from "@tscircuit/props"
import { loadRuntimeProjectConfig } from "lib/project-config"
import { mergePlatformConfigs } from "lib/shared/platform-config-utils"
import { getPlatformConfigWithCliDefaults } from "lib/shared/get-platform-config-with-cli-defaults"
import { findCircuitProjectDir } from "lib/shared/circuit-json-build-cache"
import { registerReturnCurrentSimulation } from "./register-return-current"
import { resolve } from "node:path"
import { generateCircuitJson } from "lib/shared/generate-circuit-json"
import { parseSimulationFile } from "./parse-simulation-file"
import { runPcbSpiceSimulation } from "./run-pcb-spice-simulation"

type SimulationOptions = {
  disablePartsEngine?: boolean
  output?: string
  workers?: number
}

export const registerSimulate = (program: Command) => {
  const simulateCommand = program
    .enablePositionalOptions()
    .command("simulate")
    .description("Run a simulation")

  registerReturnCurrentSimulation(simulateCommand)

  simulateCommand
    .argument("<file>", "Path to a .tsx source file", parseSimulationFile)
    .option("--disable-parts-engine", "Disable the parts engine")
    .option("--output <directory>", "Fresh PCB channel simulation directory")
    .option(
      "--workers <count>",
      "Limit concurrent native solver runs for routed PCB experiments",
      (value) => {
        const count = Number(value)
        if (!/^\d+$/.test(value) || !Number.isSafeInteger(count) || count < 1) {
          throw new InvalidArgumentError("Expected a positive safe integer")
        }
        return count
      },
    )
    .action(async (file: string, options: SimulationOptions) => {
      try {
        const projectDir = findCircuitProjectDir(file)
        const projectConfig = await loadRuntimeProjectConfig(projectDir)
        const commandPlatformConfig: PlatformConfig | undefined =
          options.disablePartsEngine === true
            ? { partsEngineDisabled: true }
            : undefined
        const platformConfig = mergePlatformConfigs(
          projectConfig?.platformConfig,
          commandPlatformConfig,
        )

        const { circuitJson } = await generateCircuitJson({
          filePath: resolve(file),
          projectDir,
          platformConfig: getPlatformConfigWithCliDefaults(platformConfig, {
            projectDir,
          }),
        })
        if (pcbSimulationInput(circuitJson)) {
          await runPcbSpiceSimulation({
            file,
            projectDir,
            circuitJson,
            output: options.output,
            workers: options.workers,
          })
          return
        }
        if (options.output || options.workers) {
          throw new Error(
            `${options.workers ? "--workers" : "--output"} requires a PCB transient channel simulation`,
          )
        }
        const spiceString = getSpiceWithPaddedSim(circuitJson)

        const { result, info, errors } = await runSimulation(spiceString)

        if (errors?.length > 0) {
          console.error(errors.join("\n"))
        }

        if (info) {
          console.log(info)
        }

        const tableContent = resultToTable(result)

        console.log(tableContent)
        process.exit(0)
      } catch (error) {
        const issue = Diagnostic.from(error)
        if (issue) console.error(JSON.stringify(issue))
        else console.error(error instanceof Error ? error.message : error)
        process.exit(1)
      }
    })
}
