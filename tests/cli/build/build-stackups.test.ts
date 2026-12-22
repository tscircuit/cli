import { expect, test } from "bun:test"
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { buildStackups } from "cli/build/build-stackups"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import fixture from "../../fixtures/stackups/multiple-boards.circuit.json"

test("build stackups use per-circuit directories and select boards by filename", async () => {
  const { tmpDir } = await getCliTestFixture()
  const circuitDir = path.join(tmpDir, "dist/boards")
  await mkdir(circuitDir, { recursive: true })
  const outputPath = path.join(circuitDir, "circuit.json")
  await writeFile(outputPath, JSON.stringify(fixture))
  const builtFiles = [
    { sourcePath: "boards.circuit.json", outputPath, ok: true },
    { sourcePath: "failed.tsx", outputPath: "missing.json", ok: false },
  ]
  await buildStackups({ builtFiles })
  expect((await readdir(path.join(circuitDir, "stackups"))).sort()).toEqual([
    "main.svg",
    "sensor.svg",
  ])
  expect(
    await readFile(path.join(circuitDir, "stackups/main.svg"), "utf8"),
  ).toContain('data-pcb-board-id="main"')
  await rm(path.join(circuitDir, "stackups"), { recursive: true })
  await buildStackups({ builtFiles, stackup: "sensor.svg" })
  expect(await readdir(path.join(circuitDir, "stackups"))).toEqual([
    "sensor.svg",
  ])
  await expect(
    buildStackups({ builtFiles, stackup: "missing" }),
  ).rejects.toThrow("not found")
  await rm(path.join(circuitDir, "stackups"), { recursive: true })
  await writeFile(outputPath, JSON.stringify([fixture[6]]))
  await buildStackups({ builtFiles })
  expect(await readdir(circuitDir)).toEqual(["circuit.json"])
})
