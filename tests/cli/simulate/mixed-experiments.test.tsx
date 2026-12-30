import { expect, test } from "bun:test"
import { join } from "node:path"
import { Circuit } from "tscircuit"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { getAnalogInput } from "./get-analog-input"
import Board from "./missing-stackup.fixture"

test("mixed experiments require separate runs before PCB stackup validation", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuit = new Circuit()
  circuit.add(<Board />)
  await circuit.renderUntilSettled()
  const records = circuit.getCircuitJson()
  records.push(
    ...(await getAnalogInput()).filter(
      (r) => r.type === "simulation_experiment",
    ),
  )
  await Bun.write(join(tmpDir, "board.json"), JSON.stringify(records))
  const result = await runCommand("tsci simulate board.json")
  expect(result.exitCode).toBe(1)
  expect(result.stderr).toContain(
    "Run PCB channel simulations and analog experiments in separate entries",
  )
}, 30000)
