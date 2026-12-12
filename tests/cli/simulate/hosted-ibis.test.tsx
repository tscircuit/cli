import { expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { simulation_ibis_model } from "circuit-json-for-pipeline"
import { runPcbSpiceSimulation } from "cli/simulate/run-pcb-spice-simulation"
import { Circuit, simulation } from "tscircuit"

test("only source simulations opt into the pipeline's HTTPS policy", async () => {
  const circuit = new Circuit()
  circuit.add(
    <board routingDisabled>
      <chip name="TX" footprint="soic4" pinLabels={{ pin1: "DQ" }} />
      <simulation.ibismodel
        componentRef=".TX"
        ibisModelUrl="https://127.0.0.1/model.ibs"
        ibisComponentName="CHIP"
        ibisPinNameToPortLabel={{ "1": "DQ" }}
      />
    </board>,
  )
  await circuit.renderUntilSettled()
  const circuitJson = circuit.getCircuitJson()
  // The bundled pipeline validates rendered assets with its own schema.
  const model = circuitJson.find(
    (record) => record.type === "simulation_ibis_model",
  )
  expect(
    simulation_ibis_model.parse(model).ibis_model_asset.project_relative_path,
  ).toBe("https://127.0.0.1/model.ibs")
  const baseDir = await mkdtemp(join(tmpdir(), "simulate-ibis-"))
  const input = {
    baseDir,
    projectDir: baseDir,
    circuitJson,
    output: join(baseDir, "out"),
  }
  try {
    await expect(
      runPcbSpiceSimulation({ ...input, file: "board.tsx" }),
    ).rejects.toThrow("public HTTPS")
    for (const file of ["board.circuit.json", "board.circuit.json.gz"]) {
      await expect(runPcbSpiceSimulation({ ...input, file })).rejects.toThrow(
        "safe project-relative",
      )
    }
  } finally {
    await rm(baseDir, { recursive: true, force: true })
  }
})
