import { expect, test } from "bun:test"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("simulate rejects invalid worker counts before loading TSX", async () => {
  const { runCommand } = await getCliTestFixture()
  for (const count of ["0", "-1", "1.5", "2x", "9007199254740992"]) {
    const { exitCode, stderr } = await runCommand(
      `tsci simulate board.tsx --workers ${count}`,
    )
    expect(exitCode).toBe(1)
    expect(stderr).toContain("Expected a positive safe integer")
  }
}, 30000)
