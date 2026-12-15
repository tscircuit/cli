import { expect, test } from "bun:test"
import { writeFile, readFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { firmwareReferenceJson } from "../../fixtures/firmware-reference-json"

test("prebuilt JSON is freshly checked by focused checks, normal checks, and builds", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const entry = path.join(tmpDir, "reference.circuit.json")
  await writeFile(entry, JSON.stringify(firmwareReferenceJson()))
  for (const command of ["check firmware", "check", "check netlist", "build"]) {
    const result = await runCommand(`tsci ${command} ${entry}`)
    expect(result.exitCode).toBe(0)
    expect(result.stdout + result.stderr).toContain(
      "requires a populated capacitor",
    )
  }
  const built = JSON.parse(
    await readFile(path.join(tmpDir, "dist/reference/circuit.json"), "utf8"),
  )
  expect(
    built.filter(
      (elm: { type: string }) =>
        elm.type === "source_firmware_compatibility_warning",
    ),
  ).toHaveLength(1)
}, 30000)
