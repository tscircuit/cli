import { withTestMaterials } from "./with-test-materials"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Circuit, simulation } from "tscircuit"

export async function getHostedIbisInput() {
  const circuit = new Circuit()
  circuit.add(
    <board
      routingDisabled
      layers={4}
      thickness="1.6mm"
      fabricatorPreset="jlcpcb_standard"
    >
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
  const circuitJson = withTestMaterials(circuit.getCircuitJson())
  const baseDir = await mkdtemp(join(tmpdir(), "simulate-ibis-"))
  globalThis.deferredCleanupFns.push(() =>
    rm(baseDir, { recursive: true, force: true }),
  )
  return {
    baseDir,
    projectDir: baseDir,
    circuitJson,
    output: join(baseDir, "out"),
  }
}
