import { expect, test } from "bun:test"
import { getComputeCostTestFixture } from "tests/fixtures/get-compute-cost-test-fixture"

test("a slow run whose summary arrives after the threshold prints it at the end", async () => {
  const fixture = await getComputeCostTestFixture({
    longRunningLogThresholdMs: 1,
  })
  fixture.root.emit("autorouting:start", fixture.phase)
  await new Promise((resolve) => setTimeout(resolve, 5))
  fixture.diagnostics.checkTimeout()
  fixture.root.emit("autorouting:end", {
    ...fixture.phase,
    computeCostSummary: fixture.computeCostSummary,
  })

  expect(fixture.logs.join("\n")).toContain(
    "hardest connections: R2.pin2 -> U1.pin2 (71 iters)",
  )
})
