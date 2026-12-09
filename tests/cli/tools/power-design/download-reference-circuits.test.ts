import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("power-design saves every matching reference circuit without requiring a chip", async () => {
  // Files
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture)
  await addReferenceCircuit(fixture, { name: "another-author/buck-reference" })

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
  Downloaded 2 reference circuits:

  TPS5430: 10–24 V input → 3.3 V, up to 2 A
    TSX: power-designs/another-author/buck-reference/dist/3v3/index.tsx
    Circuit JSON: power-designs/another-author/buck-reference/dist/3v3/circuit.json

  TPS5430: 10–24 V input → 3.3 V, up to 2 A
    TSX: power-designs/testuser/buck-reference/dist/3v3/index.tsx
    Circuit JSON: power-designs/testuser/buck-reference/dist/3v3/circuit.json

  stderr:

  files:
  --- power-designs/another-author/buck-reference/dist/3v3/circuit.json ---
  [
    {
      "type": "source_component",
      "source_component_id": "source_component_0",
      "ftype": "simple_resistor",
      "name": "R1",
      "resistance": 33.0
    }
  ]

  --- power-designs/another-author/buck-reference/dist/3v3/index.tsx ---
  export default () => (
    <board width="20mm" height="10mm">
      <schematicsheet name="Power" />
      <resistor name="R1" resistance="33" footprint="0402" />
      <trace from=".R1 > .pin1" to="net.VOUT" />
      <trace from=".R1 > .pin2" to="net.GND" />
    </board>
  )

  --- power-designs/testuser/buck-reference/dist/3v3/circuit.json ---
  [
    {
      "type": "source_component",
      "source_component_id": "source_component_0",
      "ftype": "simple_resistor",
      "name": "R1",
      "resistance": 33.0
    }
  ]

  --- power-designs/testuser/buck-reference/dist/3v3/index.tsx ---
  export default () => (
    <board width="20mm" height="10mm">
      <schematicsheet name="Power" />
      <resistor name="R1" resistance="33" footprint="0402" />
      <trace from=".R1 > .pin1" to="net.VOUT" />
      <trace from=".R1 > .pin2" to="net.GND" />
    </board>
  )
  "
`)
}, 20_000)
