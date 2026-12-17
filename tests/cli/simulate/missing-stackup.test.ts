import { expect, test } from "bun:test"
import { join } from "node:path"
import { symlink } from "node:fs/promises"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("PCB simulation reports incomplete materials before loading IBIS", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await symlink(
    join(process.cwd(), "node_modules"),
    join(tmpDir, "node_modules"),
  )
  await Bun.write(
    join(tmpDir, "board.tsx"),
    Bun.file(join(import.meta.dir, "missing-stackup.fixture.tsx")),
  )
  const result = await runCommand("tsci simulate board.tsx --output out")
  expect(result.exitCode).toBe(1)
  expect(JSON.parse(result.stderr.trim().split("\n").at(-1)!)).toMatchObject({
    code: "stackup",
    text: expect.stringContaining("pcb_stackup"),
  })
}, 30000)
