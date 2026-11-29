import { expect, test } from "bun:test"
import "bun-match-svg"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("snapshot enables phase skew from project config", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const board = Bun.file(join(import.meta.dir, "fixtures", "phase-skew.tsx"))
  await Bun.write(join(tmpDir, "phase-skew.board.tsx"), board)
  const snapshot = Bun.file(
    join(tmpDir, "__snapshots__", "phase-skew.board-pcb.snap.svg"),
  )

  const defaultRun = await runCommand("tsci snapshot --update --pcb-only")
  expect(defaultRun.exitCode).toBe(0)
  expect(await snapshot.text()).not.toContain(
    "pcb-differential-pair-phase-skew",
  )

  await Bun.write(
    join(tmpDir, "tscircuit.config.json"),
    JSON.stringify({
      pcbSnapshotSettings: { showDifferentialPairPhaseSkew: true },
    }),
  )
  const configRun = await runCommand("tsci snapshot --update --pcb-only")
  expect(configRun.exitCode).toBe(0)
  const svg = await snapshot.text()
  expect(svg.includes("pcb-differential-pair-phase-skew")).toBe(true)
  expect(svg).toMatchSvgSnapshot(import.meta.path, "phase-skew-pcb")
}, 60_000)

test("snapshot --show-phase-skew overrides config in parallel layer snapshots", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const board = Bun.file(join(import.meta.dir, "fixtures", "phase-skew.tsx"))
  await Bun.write(join(tmpDir, "phase-skew.board.tsx"), board)
  const build = await runCommand(
    "tsci build phase-skew.board.tsx --ignore-errors",
  )
  expect(build.exitCode).toBe(0)
  const circuitJson = Bun.file(
    join(tmpDir, "dist", "phase-skew", "circuit.json"),
  )
  const names = ["first.circuit", "second.circuit"]
  for (const name of names) {
    await Bun.write(join(tmpDir, `${name}.json`), circuitJson)
  }
  await Bun.write(
    join(tmpDir, "tscircuit.config.json"),
    JSON.stringify({
      pcbSnapshotSettings: { showDifferentialPairPhaseSkew: false },
    }),
  )
  const { exitCode, stdout } = await runCommand(
    "tsci snapshot *.circuit.json --update --layer top --show-phase-skew --concurrency 2",
  )

  expect(exitCode).toBe(0)
  expect(stdout).toContain("with concurrency 2")
  for (const name of names) {
    const svg = await Bun.file(
      join(tmpDir, "__snapshots__", `${name}-top.snap.svg`),
    ).text()
    expect(svg.includes("pcb-differential-pair-phase-skew")).toBe(true)
  }
}, 60_000)
