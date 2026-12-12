import { expect, test } from "bun:test"
import { Circuit, simulation } from "tscircuit"
import { loadSimulationModels } from "cli/simulate/load-simulation-models"
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

async function renderModels(ibisModelUrl: string) {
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
    loadSimulationModels({ circuitJson, baseDir: import.meta.dir }),
  ).rejects.toThrow("Expected a safe project-relative file path")
})

test("two chips share a single hosted model without changing the TSX records", async () => {
  const url = "https://example.com/chip.ibs"
  const circuitJson = await renderModels(url)
  const requested: string[] = []
  const bytes = Buffer.from("[IBIS Ver] 4.2\n[End]\n")
  const input = await loadSimulationModels({
    circuitJson,
    baseDir: import.meta.dir,
    download: async (source) => {
      requested.push(source)
      return bytes
    },
  })
  expect(requested).toEqual([url])
  const models = input.circuitJson.filter(
    (r) => r.type === "simulation_ibis_model",
  )
  for (const model of models) {
    const asset = model.ibis_model_asset
    expect(asset.url).toBe(url)
    expect(input.ibisSources[asset.project_relative_path]).toEqual(bytes)
  }
  expect(
    circuitJson.find((r) => r.type === "simulation_ibis_model")
      ?.ibis_model_asset.project_relative_path,
  ).toBe(url)
})

test("local files stay inside the project even with downloads enabled", async () => {
  const root = await mkdtemp(join(tmpdir(), "ibis-"))
  try {
    const baseDir = join(root, "project")
    await mkdir(baseDir)
    await writeFile(join(baseDir, "model.ibs"), "local")
    await symlink(join(root, "outside.ibs"), join(baseDir, "escape.ibs"))
    await writeFile(join(root, "outside.ibs"), "outside")
    const download = async () => {
      throw new Error("Unexpected download")
    }
    const { ibisSources } = await loadSimulationModels({
      baseDir,
      download,
      circuitJson: await renderModels("./model.ibs"),
    })
    expect(ibisSources["model.ibs"].toString()).toBe("local")
    await expect(
      loadSimulationModels({
        baseDir,
        download,
        circuitJson: await renderModels("./escape.ibs"),
      }),
    ).rejects.toThrow("File must remain inside")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
