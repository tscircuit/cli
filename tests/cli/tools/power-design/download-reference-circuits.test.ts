import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("power-design downloads matching reference files without requiring a chip", async () => {
  // Files
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture)

  // Command
  const command =
    "tsci tools power-design --vin-min 10 --vin-max 24 --vout 3.3 --load 2"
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
  Input: 10–24 V
  Output: 3.3 V
  Maximum load: 2 A
  Saved to: ./power-designs/testuser.buck-reference

  Example usage (from this directory):
    import PowerSupply from "./power-designs/testuser.buck-reference/dist/3v3/index"

    export default () => <PowerSupply />

  Preview:
    tsci dev ./power-designs/testuser.buck-reference/dist/3v3/index.tsx

  stderr:

  files:
  --- power-designs/testuser.buck-reference/dist/3v3/circuit.json ---
  [
    {
      "type": "source_component",
      "source_component_id": "source_component_0",
      "ftype": "simple_resistor",
      "name": "R1",
      "resistance": 33.0
    }
  ]

  --- power-designs/testuser.buck-reference/dist/3v3/index.tsx ---
  import { PowerStage } from "./power-stage"

  export default () => (
    <board width="20mm" height="10mm">
      <schematicsheet name="Power" />
      <PowerStage />
      <trace from=".R1 > .pin1" to="net.VOUT" />
      <trace from=".R1 > .pin2" to="net.GND" />
    </board>
  )

  --- power-designs/testuser.buck-reference/dist/3v3/power-stage.tsx ---
  export const PowerStage = () => (
    <resistor name="R1" resistance="33" footprint="0402" />
  )
  "
`)
}, 20_000)
