import { expect, test } from "bun:test"
import { Circuit, simulation } from "tscircuit"
import { loadIbisSources } from "@tscircuit/signal-integrity-pipeline/node"

export async function renderModels(ibisModelUrl: string) {
  const circuit = new Circuit()
  circuit.add(
    <board routingDisabled>
      {["TX", "RX"].map((name, index) => (
        <chip
          key={name}
          name={name}
          pcbX={index * 8}
          footprint="soic4"
          pinLabels={{ pin1: "DQ" }}
        />
      ))}
      {["TX", "RX"].map((name) => (
        <simulation.ibismodel
          key={name}
          componentRef={`.${name}`}
          ibisModelUrl={ibisModelUrl}
          ibisComponentName="CHIP"
          ibisPinNameToPortLabel={{ "1": "DQ" }}
        />
      ))}
    </board>,
  )
  await circuit.renderUntilSettled()
  return circuit.getCircuitJson()
}

test("hosted TSX declarations reach the filesystem loader as URLs", async () => {
  const url = "https://www.ti.com/lit/zip/scem216c"
  const circuitJson = await renderModels(url)
  const models = circuitJson.filter(
    (record) => record.type === "simulation_ibis_model",
  )
  expect(
    models.map((model) => model.ibis_model_asset.project_relative_path),
  ).toEqual([url, url])
  await expect(
    loadIbisSources({ circuitJson, baseDir: import.meta.dir }),
  ).rejects.toThrow("Expected a safe project-relative file path")
})
