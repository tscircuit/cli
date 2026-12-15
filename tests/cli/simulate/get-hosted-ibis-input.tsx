import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Circuit, simulation } from "tscircuit"

export async function getHostedIbisInput() {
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
  const baseDir = await mkdtemp(join(tmpdir(), "simulate-ibis-"))
  globalThis.deferredCleanupFns.push(() =>
    rm(baseDir, { recursive: true, force: true }),
  )
  return {
    // Synthetic test values only. Asset validation runs before simulation.
    settings: {
      ibisCorner: "typical",
      supplyImpedance: "ideal",
      materials: {
        copperConductivitySm: 58e6,
        copperRoughnessRmsUm: 0,
        permittivityFrequencyHz: 1e9,
        laminateLossTangent: 0.02,
        maskThicknessMm: 0,
        maskRelativePermittivity: 1,
        maskLossTangent: 0,
      },
    } as const,
    baseDir,
    projectDir: baseDir,
    circuitJson,
    output: join(baseDir, "out"),
  }
}
