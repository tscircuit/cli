import type { Command } from "commander"
import { runPowerDesign } from "./run-power-design"

export function registerToolsPowerDesign(program: Command) {
  program.commands
    .find((command) => command.name() === "tools")!
    .command("power-design")
    .description(
      "Download reference circuits matching input voltage, output voltage and load",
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
    .option(
      "-o, --output <directory>",
      "Save circuits in a new directory",
      "power-designs",
    )
    .addHelpText(
      "after",
      '\nSaves matching reference files and shows TSX usage and preview commands.\nEach reference uses the same directory naming as tsci clone --include-author.\nThe output directory must not already exist. No-match creates no files.\nSearches public built packages with published power requirements using the text query "power reference".\n--chip is optional and searches references associated with that chip.\n',
    )
    .action(runPowerDesign)
}
