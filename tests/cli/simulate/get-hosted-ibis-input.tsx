import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pcbSimulationInput } from "@tscircuit/signal-integrity-pipeline"
import { getChannelBoard } from "./get-channel-board"
import { withTestMaterials } from "./with-test-materials"

export async function getHostedIbisInput() {
  const circuit = await getChannelBoard("https://127.0.0.1/model.ibs")
  const pcbInput = pcbSimulationInput(
    withTestMaterials(circuit.getCircuitJson()),
  )!
  const baseDir = await mkdtemp(join(tmpdir(), "simulate-ibis-"))
  globalThis.deferredCleanupFns.push(() =>
    rm(baseDir, { recursive: true, force: true }),
  )
  return {
    baseDir,
    projectDir: baseDir,
    pcbInput,
    output: join(baseDir, "out"),
  }
}
