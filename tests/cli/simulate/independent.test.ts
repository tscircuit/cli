import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("independent decks reject invalid workers and unsupported dependencies before export", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(
    join(tmpDir, "test.cir"),
    "Mutual inductors\nL1 x 0 1n\nL2 y 0 1n\nK1 L1 L2 0.9\n.save v(x) v(y)\n.tran 1p 1n\n.end\n",
  )
  const cmd =
    "tsci simulate independent test.cir --sample-step-seconds 1e-12 --output test.raw"
  const invalid = await runCommand(cmd + " --workers 0")
  expect(invalid.exitCode).toBe(1)
  expect(invalid.stderr).toContain("--workers")
  const unsupported = await runCommand(
    cmd + " --workers 2 --relax-line-breakpoints",
  )
  expect(unsupported.exitCode).toBe(1)
  expect(
    JSON.parse(unsupported.stderr.trim().split("\n").at(-1)!),
  ).toMatchObject({ domain: "simulation", code: "simulation_capability" })
  expect(await Bun.file(join(tmpDir, "test.raw")).exists()).toBe(false)
}, 30000)
