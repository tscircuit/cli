import { expect, test } from "bun:test"
import { simulation_ibis_model } from "circuit-json"
import { runPcbSpiceSimulation } from "cli/simulate/run-pcb-spice-simulation"
import { getHostedIbisInput } from "./get-hosted-ibis-input"

test("TSX sources opt into public HTTPS validation for hosted IBIS models", async () => {
  const input = await getHostedIbisInput()
  const model = input.pcbInput.circuitJson.find(
    (record) => record.type === "simulation_ibis_model",
  )
  expect(
    simulation_ibis_model.parse(model).ibis_model_asset.project_relative_path,
  ).toBe("https://127.0.0.1/model.ibs")
  await expect(
    runPcbSpiceSimulation({ ...input, file: "board.tsx" }),
  ).rejects.toThrow("public HTTPS")
})

test.each(["board.circuit.json", "board.circuit.json.gz"])(
  "saved %s rejects hosted IBIS models and requires a project-relative path",
  async (file) => {
    const input = await getHostedIbisInput()
    await expect(runPcbSpiceSimulation({ ...input, file })).rejects.toThrow(
      "safe project-relative",
    )
  },
)
