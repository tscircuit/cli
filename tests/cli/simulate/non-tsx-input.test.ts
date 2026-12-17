import { expect, test } from "bun:test"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("simulate rejects non-TSX input before loading it", async () => {
  const { runCommand } = await getCliTestFixture()
  for (const args of [
    "board.circuit.json",
    "board.json.gz",
    "pipeline.json",
    "deck.cir",
    "board.jsx",
    "board.ts",
    "return-current board.json --frequency-hz 1000",
  ]) {
    const { exitCode, stderr } = await runCommand(`tsci simulate ${args}`)
    expect(exitCode).toBe(1)
    expect(stderr).toContain("Expected a .tsx source file")
  }
}, 30000)
