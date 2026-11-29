import { expect, test } from "bun:test"
import "bun-match-svg"
import { join } from "node:path"
import { projectConfigSchema } from "lib/project-config/project-config-schema"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("snapshot drops the configured differential pair phase skew overlay", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(
    join(tmpDir, "phase-skew.board.tsx"),
    Bun.file(join(import.meta.dir, "fixtures", "phase-skew.tsx")),
  )
  const config = {
    pcbSnapshotSettings: { showDifferentialPairPhaseSkew: true },
  }
  await Bun.write(join(tmpDir, "tscircuit.config.json"), JSON.stringify(config))
  expect(projectConfigSchema.parse(config).pcbSnapshotSettings).toEqual({})

  const { exitCode } = await runCommand("tsci snapshot --update --pcb-only")
  expect(exitCode).toBe(0)
  const svg = await Bun.file(
    join(tmpDir, "__snapshots__", "phase-skew.board-pcb.snap.svg"),
  ).text()
  expect(svg).toContain("pcb-trace")
  expect(svg).not.toContain("pcb-differential-pair-phase-skew")
  expect(svg).toMatchSvgSnapshot(import.meta.path, "phase-skew-pcb")
}, 60_000)
