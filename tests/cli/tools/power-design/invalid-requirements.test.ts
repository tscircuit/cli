import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("power-design rejects reversed input limits before downloading", async () => {
  // Files
  const fixture = await getCliTestFixture()

  // Command
  const command =
    "tsci tools power-design --vin-min 14 --vin-max 10 --vout 3.3 --load 0.5 --json"
  const result = await fixture.runCommand(command)

  // Output
  expect(`Exit code: ${result.exitCode}

stdout:
${result.stdout}
stderr:
${result.stderr}
files:
${await getProjectFileSnapshot(fixture.tmpDir)}`).toMatchInlineSnapshot(`
  "Exit code: 2

  stdout:

  stderr:
  {"error":{"error_code":"invalid_requirements","message":"Input minimum must be less than or equal to input maximum."}}

  files:
  (empty)"
`)
}, 20_000)
