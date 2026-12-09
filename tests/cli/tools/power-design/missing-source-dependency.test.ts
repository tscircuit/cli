import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("a missing transitive asset fails without leaving partial circuit files", async () => {
  // Files
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture, {
    files: {
      "dist/3v3/index.tsx": 'export { default } from "./Regulator"\n',
      "dist/3v3/Regulator.tsx":
        'import body from "./missing.glb"\nexport default () => <chip name="U1" cadModel={{ gltfUrl: body }} />\n',
    },
  })

  // Command
  const result = await fixture.runCommand(
    "tsci tools power-design --vin-min 10 --vin-max 24 --vout 3.3 --load 2 --json",
  )
  expect(result.exitCode).toBe(1)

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
        "message": "Published dependency not found: ./missing.glb (from dist/3v3/Regulator.tsx)"
      }
    ]
  }

  stderr:

  files:
  (empty)"
`)
}, 20_000)
