import { createHash } from "node:crypto"
import type { CircuitJson } from "@tscircuit/signal-integrity-pipeline"
import { loadIbisSources } from "@tscircuit/signal-integrity-pipeline/node"
import type { downloadIbis } from "./download-ibis"

export async function loadSimulationModels({
  circuitJson,
  baseDir,
  download,
}: {
  circuitJson: CircuitJson
  baseDir: string
  download?: typeof downloadIbis
}) {
  const hosted = new Map<string, string>()
  const local = circuitJson.filter((record) => {
    if (!download || record.type !== "simulation_ibis_model") return true
    const { project_relative_path: path, url } = record.ibis_model_asset
    if (path !== url || !url.startsWith("https://")) return true
    const digest = createHash("sha256").update(url).digest("hex")
    hosted.set(url, `hosted/${digest}.ibs`)
    return false
  })
  const ibisSources = await loadIbisSources({ circuitJson: local, baseDir })
  if (!download || !hosted.size) return { circuitJson, ibisSources }
  if (hosted.size > 8)
    throw new Error("At most 8 hosted IBIS models per simulation")
  for (const [url, key] of hosted) {
    if (Object.hasOwn(ibisSources, key))
      throw new Error("Conflicting IBIS model paths")
    ibisSources[key] = await download(url)
  }
  // The pipeline keys supplied bytes by a safe relative path. Never write this file.
  const resolved = circuitJson.map((record) => {
    if (record.type !== "simulation_ibis_model") return record
    const asset = record.ibis_model_asset
    const key = hosted.get(asset.project_relative_path)
    if (!key) return record
    return {
      ...record,
      ibis_model_asset: { ...asset, project_relative_path: key },
    }
  })
  return { circuitJson: resolved, ibisSources }
}
