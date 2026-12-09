import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("version-1 metadata without optional values downloads the selected artifacts", async () => {
  // Files: the website also accepts version-1 configurations without values.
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
  expect(result.exitCode).toBe(0)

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
        "input_max_volts": 24,
        "output_volts": 3.3,
        "max_load_amps": 2,
        "source_file": "power-designs/testuser/buck-reference/dist/3v3/index.tsx",
        "circuit_json_file": "power-designs/testuser/buck-reference/dist/3v3/circuit.json",
        "reference_url": "https://tscircuit.com/testuser/buck-reference?package_release_id=10000000-0000-4000-8000-000000000008&preview_file=dist%2F3v3%2Fcircuit.json#schematic"
      }
    ]
  }

  stderr:

  files:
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
