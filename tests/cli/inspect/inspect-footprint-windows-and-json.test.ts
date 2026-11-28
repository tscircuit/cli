import { expect, test } from "bun:test"
import { fp } from "@tscircuit/footprinter"
import { loadFootprintForInspection } from "cli/inspect/footprint/load-footprint-for-inspection"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

test("loadFootprintForInspection handles Windows drive paths and dist circuit.json files", async () => {
  await expect(
    loadFootprintForInspection("C:\\nonexistent\\missing-footprint.kicad_mod"),
  ).rejects.toThrow("File not found")

  const tempDir = await mkdtemp(path.join(os.tmpdir(), "tsci-inspect-json-"))
  try {
    const buildDir = path.join(tempDir, "dist", "chip")
    await mkdir(buildDir, { recursive: true })
    const circuitJsonPath = path.join(buildDir, "circuit.json")
    await writeFile(
      circuitJsonPath,
      JSON.stringify(fp.string("soic8").circuitJson()),
    )
    const loaded = await loadFootprintForInspection(circuitJsonPath)
    expect(loaded.kind).toBe("file")
    expect(loaded.circuitJson.length).toBeGreaterThan(0)
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
})
