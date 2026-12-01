import { expect, test } from "bun:test"
import { getComputeCostTestFixture } from "tests/fixtures/get-compute-cost-test-fixture"

test("a quick run without --autorouter-debug stays quiet", async () => {
  const fixture = await getComputeCostTestFixture({
    longRunningLogThresholdMs: 60_000,
  })
  fixture.root.emit("autorouting:start", fixture.phase)
  fixture.root.emit("autorouting:end", {
    ...fixture.phase,
    computeCostSummary: fixture.computeCostSummary,
  })

  expect(fixture.logs.join("\n")).not.toContain("hardest connections")
})
