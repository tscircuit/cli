import {
  Diagnostic,
  pcbSimulationInput,
} from "@tscircuit/signal-integrity-pipeline"
import type { Command } from "commander"
import { runSimulation } from "lib/eecircuit-engine/run-simulation"
import { resultToTable } from "lib/shared/result-to-table"
import { getSpiceWithPaddedSim } from "lib/shared/get-spice-with-sim"
import type { PlatformConfig } from "@tscircuit/props"
import { loadRuntimeProjectConfig } from "lib/project-config"
import { mergePlatformConfigs } from "lib/shared/platform-config-utils"
import { getPlatformConfigWithCliDefaults } from "lib/shared/get-platform-config-with-cli-defaults"
import { findCircuitProjectDir } from "lib/shared/circuit-json-build-cache"
import { registerIndependent } from "./register-independent"
import { registerReturnCurrentSimulation } from "./register-return-current"

import { loadAnalogInput } from "./load-analog-input"
import { runPcbSpiceSimulation } from "./run-pcb-spice-simulation"

type AnalogOptions = {
  disablePartsEngine?: boolean
  output?: string
}

export const registerSimulate = (program: Command) => {
  const simulateCommand = program
    .enablePositionalOptions()
    .command("simulate")
    .enablePositionalOptions()
    .description("Run a simulation")

  registerReturnCurrentSimulation(simulateCommand)
  registerIndependent(simulateCommand)

  simulateCommand
    .argument("<file>", "Path to tscircuit tsx or circuit json file")
    .option("--disable-parts-engine", "Disable the parts engine")
    .option("--output <directory>", "Fresh PCB channel simulation directory")
    .action(async (file: string, options: AnalogOptions) => {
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

        const { circuitJson, baseDir } = await loadAnalogInput({
          file,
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
            baseDir,
          })
          return
        }
        if (options.output) {
          throw new Error(
            "--output requires a PCB transient channel simulation",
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
