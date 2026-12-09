import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("power-design downloads a chip reference with JSON output", async () => {
  // Files
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture)

  // Command
  const command =
    "tsci tools power-design --chip TPS5430 --vin-min 10 --vin-max 35 --vout 5 --load 3 --output references --json"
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
  {
    "reference_circuits": [
      {
        "chip_name": "TPS5430",
        "input_min_volts": 10,
        "input_max_volts": 35,
        "output_volts": 5,
        "max_load_amps": 3,
        "configuration": {
          "outputVoltage": 5
        },
        "source_file": "references/testuser/buck-reference/dist/5v/index.tsx",
        "circuit_json_file": "references/testuser/buck-reference/dist/5v/circuit.json",
        "reference_url": "https://tscircuit.com/testuser/buck-reference?package_release_id=10000000-0000-4000-8000-000000000008&preview_file=dist%2F5v%2Fcircuit.json#schematic"
      }
    ]
  }

  stderr:

  files:
  --- references/testuser/buck-reference/dist/5v/circuit.json ---
  [
    {
      "type": "source_component",
      "source_component_id": "source_component_0",
      "ftype": "simple_resistor",
      "name": "R1",
      "resistance": 50
    }
  ]

  --- references/testuser/buck-reference/dist/5v/index.tsx ---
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
