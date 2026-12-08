import { expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const getCircuitCode = (resistorName: string) => `
export default () => (
  <board width="10mm" height="10mm">
    <resistor resistance="1k" footprint="0402" name="${resistorName}" />
  </board>
)
`

const readCircuitJson = (filePath: string): any[] =>
  JSON.parse(fs.readFileSync(filePath, "utf-8"))

test("repro: export reuses the build of another entry file with the same output directory", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  // Both entry files build to dist/index/circuit.json.
  fs.writeFileSync(path.join(tmpDir, "index.tsx"), getCircuitCode("R1"))
  fs.writeFileSync(path.join(tmpDir, "index.circuit.tsx"), getCircuitCode("R2"))

  const build = await runCommand("tsci build index.tsx")
  expect(build.exitCode).toBe(0)

  const exportResult = await runCommand(
    "tsci export index.circuit.tsx -f circuit-json",
  )
  expect(exportResult.exitCode).toBe(0)

  const exportedCircuitJson = readCircuitJson(
    path.join(tmpDir, "index.circuit.circuit.json"),
  )
  // Capture the bug as an expected result so this repro can merge green.
  // index.circuit.tsx contains R2; the stacked fix changes this expectation.
  expect(
    exportedCircuitJson.find((element) => element.type === "source_component")
      ?.name,
  ).toBe("R1")
}, 30_000)

test("repro: export reuses a build made with --disable-pcb", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  fs.writeFileSync(
    path.join(tmpDir, "partial.circuit.tsx"),
    getCircuitCode("R1"),
  )

  const build = await runCommand("tsci build partial.circuit.tsx --disable-pcb")
  expect(build.exitCode).toBe(0)

  const exportResult = await runCommand(
    "tsci export partial.circuit.tsx -f circuit-json",
  )
  expect(exportResult.exitCode).toBe(0)

  const exportedCircuitJson = readCircuitJson(
    path.join(tmpDir, "partial.circuit.circuit.json"),
  )
  // Capture the bug as an expected result so this repro can merge green.
  // The export does not disable the PCB, so R1 should have its two pads;
  // the stacked fix changes this expectation.
  expect(
    exportedCircuitJson.filter((element) => element.type === "pcb_smtpad"),
  ).toHaveLength(0)
}, 30_000)
