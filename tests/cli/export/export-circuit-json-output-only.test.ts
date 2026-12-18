import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("export circuit-json with --output writes only the output file", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuitPath = path.join(tmpDir, "index.circuit.tsx")
  await writeFile(
    circuitPath,
    `export default () => (
  <board width="10mm" height="10mm">
    <resistor name="R1" resistance="1k" footprint="0402" />
  </board>
)`,
  )

  const { stderr, exitCode } = await runCommand(
    `tsci export ${circuitPath} -f circuit-json -o board.json --disable-parts-engine`,
  )

  expect(exitCode).toBe(0)
  expect(stderr).toBe("")
  const circuitJson = JSON.parse(
    await readFile(path.join(tmpDir, "board.json"), "utf8"),
  )
  expect(
    circuitJson.find((element: any) => element.type === "source_component")
      .name,
  ).toBe("R1")
  // A later `tsci build` would build this file as a second board
  expect(existsSync(path.join(tmpDir, "index.circuit.circuit.json"))).toBe(
    false,
  )
})
