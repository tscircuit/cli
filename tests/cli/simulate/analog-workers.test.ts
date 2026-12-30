import { expect, test } from "bun:test"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("analog simulation rejects --workers", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(
    join(tmpDir, "board.tsx"),
    `export default () => (
    <board><resistor name="R1" resistance="1k" /></board>
  )`,
  )
  const { exitCode, stderr } = await runCommand(
    "tsci simulate board.tsx --workers 2",
  )
  expect(exitCode).toBe(1)
  expect(stderr).toContain(
    "--workers requires a PCB transient channel simulation",
  )
}, 30000)
