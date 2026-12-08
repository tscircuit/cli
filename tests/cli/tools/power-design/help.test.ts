import { expect, test } from "bun:test"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("power-design is listed under tools with clear file output options", async () => {
  // Files
  const fixture = await getCliTestFixture()

  // Command
  const result = await fixture.runCommand("tsci tools power-design --help")

  // Output
  expect(`Exit code: ${result.exitCode}

stdout:
${result.stdout}
stderr:
${result.stderr}
files:
${await getProjectFileSnapshot(fixture.tmpDir)}`).toMatchInlineSnapshot(`
  "Exit code: 0

  stdout:
  Usage: tsci tools power-design [options]

  Download reference circuits matching input voltage, output voltage and load

  Options:
    --vin-min <volts>         Minimum input voltage
    --vin-max <volts>         Maximum input voltage
    --vout <volts>            Output voltage
    --load <amps>             Maximum load current
    --query <query>           Registry search query (default: "power reference")
    --chip <name>             Discover the references associated with a specific
                              chip
    -o, --output <directory>  Save circuits in a new directory (default:
                              "power-designs")
    --json                    Print saved circuit paths and operating limits as
                              JSON
    -h, --help                display help for command

  Writes full Circuit JSON and configured TSX files locally when available.
  Stdout reports saved paths, or --json metadata; file contents are on disk.
  The output directory must not already exist. No-match creates no files.
  Searches public reference circuits using the text query "power reference".
  --chip is optional and uses the chip-reference lookup instead of text search.


  stderr:

  files:
  (empty)"
`)
})
