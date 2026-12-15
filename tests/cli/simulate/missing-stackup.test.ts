import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getChannelBoard } from "./get-channel-board"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("missing board data identifies Circuit JSON fields before loading IBIS", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const board = await getChannelBoard()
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
  expect(issue.text).toContain("pcb_stackup")
  expect(issue.text).toContain("copper.rms_surface_roughness")
  expect(issue.text).toContain("dielectric.loss_tangent")
  expect(issue.text).not.toContain("electrical_conductivity_s_per_m")
  expect(issue.subjects).toContainEqual({
    kind: "record",
    id: board.getCircuitJson().find((record) => record.type === "pcb_stackup")!
      .pcb_stackup_id,
  })
  expect(issue.subjects).toContainEqual({
    kind: "option",
    id: "materials.copperRoughnessRmsUm",
  })
  const help = await runCommand("tsci simulate --help")
  expect(help.exitCode).toBe(0)
  expect(help.stdout).not.toContain("--pcb-settings")
  expect(await Bun.file(join(tmpDir, "out/stages.json")).exists()).toBe(false)
}, 30000)
