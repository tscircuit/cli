import type { PlatformConfig } from "@tscircuit/props"
import { Diagnostic } from "@tscircuit/signal-integrity-pipeline"
import type { Command } from "commander"
import { runSimulation } from "lib/eecircuit-engine/run-simulation"
import { loadRuntimeProjectConfig } from "lib/project-config"
import { findCircuitProjectDir } from "lib/shared/circuit-json-build-cache"
import { getPlatformConfigWithCliDefaults } from "lib/shared/get-platform-config-with-cli-defaults"
import { getSpiceWithPaddedSim } from "lib/shared/get-spice-with-sim"
import { mergePlatformConfigs } from "lib/shared/platform-config-utils"
import { resultToTable } from "lib/shared/result-to-table"
import { loadPcbSettings } from "./load-pcb-settings"
import { registerIndependent } from "./register-independent"
import { registerReturnCurrentSimulation } from "./register-return-current"

import { loadAnalogInput } from "./load-analog-input"
import { runPcbSpiceSimulation } from "./run-pcb-spice-simulation"

type AnalogOptions = {
  disablePartsEngine?: boolean
  pcbSettings?: string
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
    .option(
      "--pcb-settings <file>",
      "Optional PCB simulation overrides (defaults to board materials, typical IBIS and ideal supplies)",
    )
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
        const engines = circuitJson.flatMap((record) =>
          record.type === "simulation_experiment" ? [record.spice_engine] : [],
        )
        if (engines.includes("pcb_spice")) {
          throw new Error(
            'Replace spiceEngine="pcb_spice" with <simulation.pcbtransientchannelsimulation> and regenerate Circuit JSON',
          )
        }
        if (
          circuitJson.some(
            (record) =>
              record.type === "simulation_pcb_transient_channel_simulation",
          )
        ) {
          if (engines.length > 0) {
            throw new Error(
              "Run PCB channel simulations and analog experiments in separate entries",
            )
          }
          await runPcbSpiceSimulation({
            file,
            projectDir,
            circuitJson,
            settings: await loadPcbSettings({
              file: options.pcbSettings,
              circuitJson,
            }),
            output: options.output,
            baseDir,
          })
          return
        }
        if (engines.some((engine) => engine && engine !== "ngspice")) {
          throw new Error("simulate supports ngspice for analog experiments")
        }
        if (options.pcbSettings !== undefined)
          throw new Error(
            "--pcb-settings requires a PCB transient channel simulation",
          )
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
