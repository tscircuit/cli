import { readFile } from "node:fs/promises"
import type { Board } from "@tscircuit/signal-integrity-pipeline"

export type PcbSettings = Omit<
  Board,
  "circuitJson" | "ibisSources" | "experiments"
>

// The pipeline owns physical validation. Keep circuit and asset loading in the CLI.
export const loadPcbSettings = async (file?: string): Promise<PcbSettings> => {
  if (!file)
    throw new Error(
      "PCB channel simulations require --pcb-settings <file> with materials, ibisCorner and supplyImpedance",
    )
  const settings = JSON.parse(await readFile(file, "utf8"))
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new Error("--pcb-settings must contain a JSON object")
  }
  const allowed: (keyof PcbSettings)[] = [
    "materials",
    "ibisCorner",
    "supplyImpedance",
    "accuracy",
    "ibisSwitchingCoefficientTolerance",
    "nearbyGapMm",
    "captureDrivers",
    "disabledAggressorPorts",
    "referenceEdgeLimitMm",
    "viaCoaxDiameterMm",
  ]
  for (const key of Object.keys(settings)) {
    if (!allowed.some((option) => option === key))
      throw new Error(`Unknown PCB setting: ${key}`)
  }
  return settings
}
