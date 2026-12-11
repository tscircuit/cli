import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("power-design finds a configured reference through another associated chip", async () => {
  // Files
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture)

  // Command
  const command =
    "tsci tools power-design --chip LM358 --vin-min 10 --vin-max 35 --vout 5 --load 3 --output references"
  const result = await fixture.runCommand(command)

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
  Downloaded 1 reference circuit:

  Reference: https://tscircuit.com/testuser/buck-reference
  Input: 10–35 V
  Output: 5 V
  Maximum load: 3 A
  Saved to: ./references/testuser.buck-reference

  Example usage (from this directory):
    import PowerSupply from "./references/testuser.buck-reference/dist/5v/index"

    export default () => <PowerSupply />

  Preview:
    tsci dev ./references/testuser.buck-reference/dist/5v/index.tsx

  stderr:

  files:
  --- references/testuser.buck-reference/dist/5v/circuit.json ---
  [
    {
      "type": "source_component",
      "source_component_id": "source_component_0",
      "ftype": "simple_resistor",
      "name": "R1",
      "resistance": 50
    }
  ]

  --- references/testuser.buck-reference/dist/5v/index.tsx ---
  export default () => (
    <board width="20mm" height="10mm">
      <schematicsheet name="Power" />
      <resistor name="R1" resistance="50" footprint="0402" />
      <trace from=".R1 > .pin1" to="net.VOUT" />
      <trace from=".R1 > .pin2" to="net.GND" />
    </board>
  )
  "
`)
}, 20_000)
