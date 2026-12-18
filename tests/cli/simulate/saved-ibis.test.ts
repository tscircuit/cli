import { expect, test } from "bun:test"
import { runPcbSpiceSimulation } from "cli/simulate/run-pcb-spice-simulation"
import { getHostedIbisInput } from "./get-hosted-ibis-input"

test("saved Circuit JSON requires project-relative IBIS models", async () => {
  const input = await getHostedIbisInput()
  for (const file of ["board.circuit.json", "board.circuit.json.gz"]) {
    await expect(runPcbSpiceSimulation({ ...input, file })).rejects.toThrow(
      "safe project-relative",
    )
  }
})
