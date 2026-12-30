import { expect, test } from "bun:test"
import { join } from "node:path"
import { Circuit } from "tscircuit"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import Board from "./missing-stackup.fixture"

test("PCB simulation reports incomplete materials before loading IBIS", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuit = new Circuit()
  circuit.add(Board())
  await circuit.renderUntilSettled()
  const json = circuit.getCircuitJson()
  const stack = json.find((item) => item.type === "pcb_stackup")!
  for (const layer of stack.layers) {
    if (layer.layer_type === "dielectric")
      layer.dielectric_characteristics = undefined
  }
  await Bun.write(join(tmpDir, "board.json"), JSON.stringify(json))
  const result = await runCommand("tsci simulate board.json --output out")
  expect(result.exitCode).toBe(1)
  expect(JSON.parse(result.stderr.trim().split("\n").at(-1)!)).toMatchObject({
    code: "stackup",
    text: expect.stringContaining("dielectric.dielectric_characteristics"),
  })
}, 30000)
