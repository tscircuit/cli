import { expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import type { AnyCircuitElement } from "circuit-json"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const getCircuitCode = (resistorName: string) => `
export default () => (
  <board width="10mm" height="10mm">
    <resistor resistance="1k" footprint="0402" name="${resistorName}" />
  </board>
)
`

const readCircuitJson = (filePath: string): AnyCircuitElement[] =>
  JSON.parse(fs.readFileSync(filePath, "utf-8"))

test("export does not reuse the build of another entry file with the same output directory", async () => {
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
  expect(
    exportedCircuitJson.find((element) => element.type === "source_component")
      ?.name,
  ).toBe("R2")
}, 30_000)

test("export picks up a resistor value changed only in an imported module", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const partPath = path.join(tmpDir, "part.mts")

  fs.writeFileSync(partPath, 'export const resistance = "1k"')
  fs.writeFileSync(
    path.join(tmpDir, "board.circuit.tsx"),
    `import { resistance } from "./part.mts"
export default () => (
  <board width="10mm" height="10mm">
    <resistor name="R1" resistance={resistance} footprint="0402" />
  </board>
)`,
  )

  const build = await runCommand("tsci build board.circuit.tsx")
  expect(build.exitCode).toBe(0)

  fs.writeFileSync(partPath, 'export const resistance = "2k"')
  const result = await runCommand(
    "tsci export board.circuit.tsx -f circuit-json",
  )
  expect(result.exitCode).toBe(0)

  const exported = readCircuitJson(
    path.join(tmpDir, "board.circuit.circuit.json"),
  )
  expect(exported).toContainEqual(
    expect.objectContaining({
      type: "source_component",
      name: "R1",
      resistance: 2000,
    }),
  )
}, 30_000)

test("export does not reuse a build made with --disable-pcb", async () => {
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
  // The export does not disable the PCB, so R1 has its two pads.
  expect(
    exportedCircuitJson.filter((element) => element.type === "pcb_smtpad"),
  ).toHaveLength(2)
}, 30_000)
