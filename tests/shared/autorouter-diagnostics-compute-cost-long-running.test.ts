import { expect, test } from "bun:test"
import { getComputeCostTestFixture } from "tests/fixtures/get-compute-cost-test-fixture"

const HARDEST = "hardest connections: R2.pin2 -> U1.pin2 (71 iters)"
const waitPastThreshold = () => new Promise((resolve) => setTimeout(resolve, 5))

// No --autorouter-debug: only the >10s long-running diagnostics are enabled.
test.failing(
  "a slow run prints its hardest connections once it is flagged as long-running",
  async () => {
    const fixture = await getComputeCostTestFixture({
      longRunningLogThresholdMs: 1,
    })
    fixture.root.emit("autorouting:start", fixture.phase)
    fixture.root.emit("autorouting:progress", {
      ...fixture.phase,
      computeCostSummary: fixture.computeCostSummary,
    })
    await waitPastThreshold()
    fixture.diagnostics.checkTimeout()

    expect(fixture.logs.join("\n")).toContain("has been running for")
    expect(fixture.logs.join("\n")).toContain(HARDEST)

    fixture.root.emit("autorouting:end", fixture.phase)
    expect(fixture.logs.filter((line) => line.includes(HARDEST))).toHaveLength(
      1,
    )
  },
)

test.failing(
  "a slow run whose summary arrives after the threshold prints it at the end",
  async () => {
    const fixture = await getComputeCostTestFixture({
      longRunningLogThresholdMs: 1,
    })
    fixture.root.emit("autorouting:start", fixture.phase)
    await waitPastThreshold()
    fixture.diagnostics.checkTimeout()
    fixture.root.emit("autorouting:end", {
      ...fixture.phase,
      computeCostSummary: fixture.computeCostSummary,
    })

    expect(fixture.logs.join("\n")).toContain(HARDEST)
  },
)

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
