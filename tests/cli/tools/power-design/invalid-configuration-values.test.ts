import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("optional configuration values still reject an explicit null", async () => {
  // Files
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture, {
    files: {
      "dist/power-reference.json": JSON.stringify({
        version: 1,
        chip: "TPS5430",
        datasheetUrl: "https://www.ti.com/lit/ds/symlink/tps5430.pdf",
        inputMinVolts: 10,
        inputMaxVolts: 24,
        outputVolts: 3.3,
        maxLoadAmps: 2,
        configurations: [
          {
            inputMinVolts: 10,
            inputMaxVolts: 24,
            outputVolts: 3.3,
            maxLoadAmps: 2,
            values: null,
            circuitJsonPath: "dist/3v3/circuit.json",
            sourcePath: "dist/3v3/index.tsx",
          },
        ],
      }),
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
        "error_code": "reference_unavailable",
        "message": "Invalid published configuration values"
      }
    ]
  }

  stderr:

  files:
  (empty)"
`)
}, 20_000)
