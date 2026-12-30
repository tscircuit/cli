import { expect, spyOn, test } from "bun:test"
import * as native from "@tscircuit/signal-integrity-pipeline/node"
import { runPcbSpiceSimulation } from "cli/simulate/run-pcb-spice-simulation"
import { getHostedIbisInput } from "./get-hosted-ibis-input"

test("PCB simulation leaves the worker limit unset or forwards the requested count", async () => {
  const input = { ...(await getHostedIbisInput()), file: "board.tsx" }
  const load = spyOn(native, "loadIbisSources").mockResolvedValue({})
  const create = spyOn(native, "createNativeSolver").mockImplementation(() => {
    throw new Error("stop before solve")
  })
  try {
    await expect(runPcbSpiceSimulation(input)).rejects.toThrow(
      "stop before solve",
    )
    await expect(
      runPcbSpiceSimulation({ ...input, workers: 3 }),
    ).rejects.toThrow("stop before solve")
    expect(create.mock.calls).toEqual([
      [{ maxConcurrentRuns: undefined }],
      [{ maxConcurrentRuns: 3 }],
    ])
  } finally {
    create.mockRestore()
    load.mockRestore()
  }
})
