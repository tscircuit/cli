import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("a downloaded reference TSX can be built directly with tsci", async () => {
  // Files
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture)

  // Commands
  const download = await fixture.runCommand(
    "tsci tools power-design --vin-min 10 --vin-max 24 --vout 3.3 --load 2",
  )
  const downloadedFiles = await getProjectFileSnapshot(fixture.tmpDir)
  const build = await fixture.runCommand(
    "tsci build power-designs/testuser/buck-reference/3v3/index.tsx --disable-pcb --routing-disabled --disable-parts-engine",
  )

  // Output
  expect(`Download exit code: ${download.exitCode}
stdout:
${download.stdout}
stderr:
${download.stderr}
downloaded files:
${downloadedFiles}

Build exit code: ${build.exitCode}
stdout:
${build.stdout}
stderr:
${build.stderr}`).toMatchInlineSnapshot(`
  "Download exit code: 0
  stdout:
  Downloaded 1 reference circuit:

  TPS5430: 10–24 V input → 3.3 V, up to 2 A
    TSX: power-designs/testuser/buck-reference/3v3/index.tsx
    Circuit JSON: power-designs/testuser/buck-reference/3v3/circuit.json

  stderr:

  downloaded files:
  --- power-designs/testuser/buck-reference/3v3/circuit.json ---
  [
    {
      "type": "source_component",
      "source_component_id": "source_component_0",
      "ftype": "simple_resistor",
      "name": "R1",
      "resistance": 33.0
    }
  ]

  --- power-designs/testuser/buck-reference/3v3/index.tsx ---
  export default () => (
    <board width="20mm" height="10mm">
      <schematicsheet name="Power" />
      <resistor name="R1" resistance="33" footprint="0402" />
      <trace from=".R1 > .pin1" to="net.VOUT" />
      <trace from=".R1 > .pin2" to="net.GND" />
    </board>
  )


  Build exit code: 0
  stdout:
  Building 1 file(s)...
  Building power-designs/testuser/buck-reference/3v3/index.tsx...
  Generating circuit JSON...
  Circuit JSON written to dist/power-designs/testuser/buck-reference/3v3/index/circuit.json

  Build complete
    Circuits  1 passed
    Output    dist

  ✓ Done
  Build exiting with code 0: build finished successfully

  stderr:
  "
`)
}, 30_000)
