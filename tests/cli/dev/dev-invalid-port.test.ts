import { expect, test } from "bun:test"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("dev rejects invalid --port values without starting the server", async () => {
  const { runCommand } = await getCliTestFixture()

  for (const invalidPort of ["abc", "0", "99999", "3020abc"]) {
    const { stdout, stderr, exitCode } = await runCommand(
      `tsci dev --port ${invalidPort}`,
    )

    expect(exitCode).not.toBe(0)
    expect(stderr).toContain("Port must be an integer between 1 and 65535")
    expect(stdout).not.toContain("ready in")
    expect(stdout).not.toContain("Local:")
  }
}, 30_000)
