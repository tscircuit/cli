import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getPcbSettingsBoard } from "./get-pcb-settings-board"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("PCB settings are explicit and pipeline errors retain structured codes", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const board = await getPcbSettingsBoard()
  await writeFile(join(tmpDir, "test.ibs"), "[IBIS Ver] 4.2")
  await writeFile(
    join(tmpDir, "board.json"),
    JSON.stringify(board.getCircuitJson()),
  )
  const cmd = "tsci simulate board.json --output out"
  const missing = await runCommand(cmd)
  expect(missing.exitCode).toBe(1)
  const issue = JSON.parse(missing.stderr.trim().split("\n").at(-1)!)
  expect(issue.code).toBe("stackup")
  expect(issue.hint).toContain('<board fabricatorPreset="jlcpcb_standard"')
  expect(issue.hint).toContain("--pcb-settings")
  expect(issue.hint).toContain("laminateLossTangent")
  expect(issue.hint).not.toContain("copperConductivitySm")
  await writeFile(
    join(tmpDir, "settings.json"),
    JSON.stringify({
      ibisCorner: "typical",
      supplyImpedance: "ideal",
      materials: {},
    }),
  )
  const invalid = await runCommand(`${cmd} --pcb-settings settings.json`)
  expect(invalid.exitCode).toBe(1)
  expect(JSON.parse(invalid.stderr.trim().split("\n").at(-1)!)).toMatchObject({
    code: "stackup",
    domain: "pipeline",
  })
  expect(await Bun.file(join(tmpDir, "out/stages.json")).exists()).toBe(false)
}, 30000)
