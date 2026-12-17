import { expect, spyOn, test } from "bun:test"
import * as native from "@tscircuit/signal-integrity-pipeline/node"
import { simulation_ibis_model } from "circuit-json"
import { runPcbSpiceSimulation } from "cli/simulate/run-pcb-spice-simulation"
import { getHostedIbisInput } from "./get-hosted-ibis-input"

test("TSX sources opt into public HTTPS validation for hosted IBIS models", async () => {
  const input = await getHostedIbisInput()
  const model = input.circuitJson.find(
    (record) => record.type === "simulation_ibis_model",
  )
  expect(
    simulation_ibis_model.parse(model).ibis_model_asset.project_relative_path,
  ).toBe("https://127.0.0.1/model.ibs")
  await expect(
    runPcbSpiceSimulation({ ...input, file: "board.tsx" }),
  ).rejects.toThrow("public HTTPS")
})

test.each([undefined, 3])(
  "PCB simulation forwards worker limit %p",
  async (workers) => {
    const input = await getHostedIbisInput()
    const load = spyOn(native, "loadIbisSources").mockResolvedValue({})
    const create = spyOn(native, "createNativeSolver").mockImplementation(
      () => {
        throw new Error("stop before solve")
      },
    )
    try {
      await expect(
        runPcbSpiceSimulation({ ...input, file: "board.tsx", workers }),
      ).rejects.toThrow("stop before solve")
      expect(create).toHaveBeenCalledWith({ maxConcurrentRuns: workers })
    } finally {
      create.mockRestore()
      load.mockRestore()
    }
  },
)
