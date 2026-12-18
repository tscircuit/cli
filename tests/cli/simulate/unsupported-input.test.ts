import { expect, test } from "bun:test"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("simulate rejects unsupported input before loading it", async () => {
  const { runCommand } = await getCliTestFixture()
  for (const args of [
    "deck.cir",
    "board.jsx",
    "board.ts",
    "return-current board.json.gz --frequency-hz 1000",
  ]) {
    const { exitCode, stderr } = await runCommand(`tsci simulate ${args}`)
    expect(exitCode).toBe(1)
    expect(stderr).toContain("Expected one of .tsx, .json")
  }
}, 30000)
