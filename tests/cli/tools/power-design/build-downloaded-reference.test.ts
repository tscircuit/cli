import { expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import path from "node:path"
import type { AnyCircuitElement } from "circuit-json"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"

test("downloaded TSX builds with nested imports, JSON and a binary asset", async () => {
  // Files: the selected entry imports a directory outside dist; its barrel
  // re-exports a TSX file using a JavaScript extension.
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture, {
    files: {
      "dist/3v3/index.tsx": `import { Regulator } from "../../components"
export default () => (
  <board width="20mm" height="10mm">
    <schematicsheet name="Power" />
    <Regulator />
    <trace from=".R1 > .pin1" to="net.VOUT" />
    <trace from=".R1 > .pin2" to="net.GND" />
  </board>
)
`,
      "components/index.ts": `export { Regulator } from "./Regulator.js"\n`,
      "components/Regulator.tsx": `import "./index"
import settings from "../settings.json"
import body from "../assets/body.glb"
export const Regulator = () => (
  <resistor name="R1" resistance={settings.resistance} footprint="0402" cadModel={{ gltfUrl: body }} />
)
`,
      "settings.json": '{"resistance":"47"}\n',
      "assets/body.glb": Buffer.from(
        "Z2xURgIAAABMAAAAOAAAAEpTT057ImFzc2V0Ijp7InZlcnNpb24iOiIyLjAifSwic2NlbmUiOjAsInNjZW5lcyI6W3t9XX0gICAgIA==",
        "base64",
      ),
      "components/unused.ts":
        "throw new Error('Do not download unrelated files')\n",
    },
  })

  // Commands
  const download = await fixture.runCommand(
    "tsci tools power-design --vin-min 10 --vin-max 24 --vout 3.3 --load 2",
  )
  const downloadedFiles = await getProjectFileSnapshot(fixture.tmpDir)
  const build = await fixture.runCommand(
    "tsci build power-designs/testuser/buck-reference/dist/3v3/index.tsx --disable-pcb --routing-disabled --disable-parts-engine",
  )
  expect(build.exitCode).toBe(0)

  // Output: include the actual component generated from the imported JSON.
  const circuitJson: AnyCircuitElement[] = JSON.parse(
    await readFile(
      path.join(
        fixture.tmpDir,
        "dist/power-designs/testuser/buck-reference/dist/3v3/index/circuit.json",
      ),
      "utf8",
    ),
  )
  const resistor = circuitJson.find(
    (component) =>
      component.type === "source_component" && component.name === "R1",
  )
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
${build.stderr}
R1 resistance: ${resistor?.type === "source_component" && resistor.ftype === "simple_resistor" ? resistor.resistance : "missing"}`).toMatchInlineSnapshot(`
  "Download exit code: 0
  stdout:
  Downloaded 1 reference circuit:

  TPS5430: 10–24 V input → 3.3 V, up to 2 A
    TSX: power-designs/testuser/buck-reference/dist/3v3/index.tsx
    Circuit JSON: power-designs/testuser/buck-reference/dist/3v3/circuit.json

  stderr:

  downloaded files:
  --- power-designs/testuser/buck-reference/assets/body.glb ---
  base64: Z2xURgIAAABMAAAAOAAAAEpTT057ImFzc2V0Ijp7InZlcnNpb24iOiIyLjAifSwic2NlbmUiOjAsInNjZW5lcyI6W3t9XX0gICAgIA==

  --- power-designs/testuser/buck-reference/components/index.ts ---
  export { Regulator } from "./Regulator.js"

  --- power-designs/testuser/buck-reference/components/Regulator.tsx ---
  import "./index"
  import settings from "../settings.json"
  import body from "../assets/body.glb"
  export const Regulator = () => (
    <resistor name="R1" resistance={settings.resistance} footprint="0402" cadModel={{ gltfUrl: body }} />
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
  import { Regulator } from "../../components"
  export default () => (
    <board width="20mm" height="10mm">
      <schematicsheet name="Power" />
      <Regulator />
      <trace from=".R1 > .pin1" to="net.VOUT" />
      <trace from=".R1 > .pin2" to="net.GND" />
    </board>
  )

  --- power-designs/testuser/buck-reference/settings.json ---
  {"resistance":"47"}


  Build exit code: 0
  stdout:
  Building 1 file(s)...
  Building power-designs/testuser/buck-reference/dist/3v3/index.tsx...
  Generating circuit JSON...
  Circuit JSON written to dist/power-designs/testuser/buck-reference/dist/3v3/index/circuit.json

  Build complete
    Circuits  1 passed
    Output    dist

  ✓ Done
  Build exiting with code 0: build finished successfully

  stderr:

  R1 resistance: 47"
`)
}, 30_000)
