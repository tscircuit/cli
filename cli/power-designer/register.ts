import type { Command } from "commander"
import { runPowerDesigner } from "./run-power-designer"

export function registerPowerDesigner(program: Command) {
  program
    .command("power-designer")
    .description(
      "Find published power reference configurations matching electrical requirements",
    )
    .requiredOption("--vin-min <volts>", "Minimum input voltage")
    .requiredOption("--vin-max <volts>", "Maximum input voltage")
    .requiredOption("--vout <volts>", "Output voltage")
    .requiredOption("--load <amps>", "Maximum load current")
    .option("--query <query>", "Registry search query", "power reference")
    .option(
      "--chip <name>",
      "Discover the references associated with a specific chip",
    )
    .option("--json", "Output matches and their registry links as JSON")
    .addHelpText(
      "after",
      "\nSearches public, listed, built packages with published electrical limits.\nThe default query is a text search, not an exhaustive electrical index.\n--chip uses the existing chip-reference lookup and ignores --query.\n",
    )
    .action(runPowerDesigner)
}
