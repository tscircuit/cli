import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("power-design rejects a published path outside the release artifacts", async () => {
  // Files
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture, {
    files: {
      "dist/power-reference.json": JSON.stringify({
        version: 1,
        chip: "TPS5430",
        configurations: [
          {
            inputMinVolts: 10,
            inputMaxVolts: 24,
            outputVolts: 3.3,
            maxLoadAmps: 2,
            values: { outputVoltage: 3.3 },
            circuitJsonPath: "dist/../../outside.json",
            sourcePath: "dist/3v3/index.tsx",
          },
        ],
      }),
    },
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
  testuser/buck-reference: Expected a release artifact path

  files:
  (empty)"
`)
}, 20_000)
