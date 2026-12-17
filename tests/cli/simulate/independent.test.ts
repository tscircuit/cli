import { expect, test } from "bun:test"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("independent decks reject invalid workers and unsupported dependencies before export", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(
    join(tmpDir, "test.cir"),
    "Mutual inductors\nL1 x 0 1n\nL2 y 0 1n\nK1 L1 L2 0.9\n.save v(x) v(y)\n.tran 1p 1n\n.end\n",
  )
  const cmd =
    "tsci simulate independent test.cir --sample-step-seconds 1e-12 --output test.raw"
  const invalid = await runCommand(`${cmd} --workers 0`)
  expect(invalid.exitCode).toBe(1)
  expect(invalid.stderr).toContain("--workers")
  const unsupported = await runCommand(
    `${cmd} --workers 2 --relax-line-breakpoints`,
  )
  expect(unsupported.exitCode).toBe(1)
  expect(
    JSON.parse(unsupported.stderr.trim().split("\n").at(-1)!),
  ).toMatchObject({ domain: "simulation", code: "simulation_capability" })
  expect(await Bun.file(join(tmpDir, "test.raw")).exists()).toBe(false)
}, 30000)

test.skipIf(!Bun.which("ngspice"))(
  "one and two workers export identical waveforms for two independent lines",
  async () => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    await Bun.write(
      join(tmpDir, "lines.cir"),
      `Two uncoupled lines
V1 a 0 PWL(0 0 100p 1)
T1 a 0 x 0 Z0=50 TD=100p
R1 x 0 50
V2 b 0 PWL(0 0 100p 2)
T2 b 0 y 0 Z0=50 TD=200p
R2 y 0 50
.save v(x) v(y)
.tran 10p 1n
.end
`,
    )
    for (const workers of [1, 2]) {
      const result = await runCommand(
        `tsci simulate independent lines.cir --sample-step-seconds 1e-11 --workers ${workers} --output ${workers}.raw`,
      )
      expect(result.exitCode).toBe(0)
      expect(JSON.parse(result.stdout)).toMatchObject({ jobs: 2, vectors: 3 })
    }
    const serial = await Bun.file(join(tmpDir, "1.raw")).text()
    expect(serial).toContain("No. Points: 101")
    expect(await Bun.file(join(tmpDir, "2.raw")).text()).toBe(serial)
  },
  30000,
)
