import { expect, test } from "bun:test"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { getAnalogInput } from "./get-analog-input"

test("simulate explains how to migrate pcb_spice and rejects unknown engines", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const records = await getAnalogInput()
  const experiment = records.find((r) => r.type === "simulation_experiment")!
  for (const [spice_engine, message] of [
    [
      "pcb_spice",
      'Replace spiceEngine="pcb_spice" with <simulation.pcbtransientchannelsimulation> and regenerate Circuit JSON',
    ],
    ["unknown", "simulate supports ngspice for analog experiments"],
  ] as const) {
    Object.assign(experiment, { spice_engine })
    await Bun.write(join(tmpDir, "board.json"), JSON.stringify(records))
    const result = await runCommand("tsci simulate board.json")
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(message)
  }
}, 30000)
