import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("a source dependency cannot escape its reference package directory", async () => {
  // Files
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture, {
    files: {
      "dist/3v3/index.tsx": 'export { default } from "../../../outside.tsx"\n',
      "../outside.tsx": "export default () => <board />\n",
    },
  })

  // Command
  const result = await fixture.runCommand(
    "tsci tools power-design --vin-min 10 --vin-max 24 --vout 3.3 --load 2 --json",
  )

  // Output
  expect(result.exitCode).toBe(1)
  expect(`Exit code: ${result.exitCode}
stdout:
${result.stdout}
stderr:
${result.stderr}
files:
${await getProjectFileSnapshot(fixture.tmpDir)}`).toMatchInlineSnapshot(`
  "Exit code: 1
  stdout:
  {
    "reference_circuits": [],
    "errors": [
      {
        "reference_name": "testuser/buck-reference",
        "error_code": "download_failed",
        "message": "Invalid published dependency path: ../outside.tsx"
      }
    ]
  }

  stderr:

  files:
  (empty)"
`)
}, 20_000)
