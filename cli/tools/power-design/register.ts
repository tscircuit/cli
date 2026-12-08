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
    .option("--json", "Print saved circuit paths and operating limits as JSON")
    .addHelpText(
      "after",
      '\nWrites full Circuit JSON and configured TSX files locally when available.\nStdout reports saved paths, or --json metadata; file contents are on disk.\nThe output directory must not already exist. No-match creates no files.\nSearches public reference circuits using the text query "power reference".\n--chip is optional and uses the chip-reference lookup instead of text search.\n',
    )
    .action(runPowerDesign)
}
