import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("power-design leaves no partial files when published TSX is missing", async () => {
  // Files
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture, {
    files: { "dist/3v3/index.tsx": null },
  })

  // Command
  const command =
    "tsci tools power-design --vin-min 10 --vin-max 14 --vout 3.3 --load 0.5 --json"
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
  {
    "reference_circuits": [],
    "errors": [
      {
        "reference_name": "testuser/buck-reference",
        "error_code": "download_failed",
        "message": "Published artifact not found: dist/3v3/index.tsx"
      }
    ]
  }

  stderr:

  files:
  (empty)"
`)
}, 20_000)
