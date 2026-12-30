import { expect, test } from "bun:test"
import { getComputeCostTestFixture } from "tests/fixtures/get-compute-cost-test-fixture"

// No --autorouter-debug: only the >10s long-running diagnostics are enabled.
test("a slow run prints its hardest connections once it is flagged as long-running", async () => {
  const fixture = await getComputeCostTestFixture({
    longRunningLogThresholdMs: 1,
  })
  const hardest = "hardest connections: R2.pin2 -> U1.pin2 (71 iters)"
  fixture.root.emit("autorouting:start", fixture.phase)
  fixture.root.emit("autorouting:progress", {
    ...fixture.phase,
    computeCostSummary: fixture.computeCostSummary,
  })
  await new Promise((resolve) => setTimeout(resolve, 5))
  fixture.diagnostics.checkTimeout()

  expect(fixture.logs.join("\n")).toContain("has been running for")
  expect(fixture.logs.join("\n")).toContain(hardest)

  fixture.root.emit("autorouting:end", fixture.phase)
  expect(fixture.logs.filter((line) => line.includes(hardest))).toHaveLength(1)
})
