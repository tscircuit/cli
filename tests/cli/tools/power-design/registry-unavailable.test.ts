import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"
import { resolve } from "node:path"

test("power-design reports a registry failure without creating files", async () => {
  // Files
  const fixture = await getCliTestFixture({
    preload: resolve("tests/fixtures/power-design-registry-preload.ts"),
  })

  // Command
  const command =
    "tsci tools power-design --vin-min 10 --vin-max 14 --vout 3.3 --load 0.5"
  const result = await fixture.runCommand(command)

  // Output
  expect(`Exit code: ${result.exitCode}

stdout:
${result.stdout}
stderr:
${result.stderr}
files:
${await getProjectFileSnapshot(fixture.tmpDir)}`).toMatchInlineSnapshot(`
  "Exit code: 1

  stdout:

  stderr:
  FAIL [503]: POST /api/packages/search
  unavailable: Registry unavailable

  Request Body:
  {
    "query": "power reference"
  }

  {
    "error": {
      "error_code": "unavailable",
      "message": "Registry unavailable"
    }
  }

  files:
  (empty)"
`)
}, 20_000)
