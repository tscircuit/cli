import { readFile } from "node:fs/promises"
import type { Board } from "@tscircuit/signal-integrity-pipeline"

import { selectDielectricFrequency } from "./select-dielectric-frequency"
import { stackupMaterials } from "./stackup-materials"

export type PcbSettings = Omit<
  Board,
  "circuitJson" | "ibisSources" | "experiments"
>

// The pipeline owns physical validation. Keep circuit and asset loading in the CLI.
export const loadPcbSettings = async ({
  file,
  circuitJson,
}: {
  file?: string
  circuitJson: Board["circuitJson"]
}): Promise<{ settings: PcbSettings; circuitJson: Board["circuitJson"] }> => {
  const settings =
    file === undefined ? {} : JSON.parse(await readFile(file, "utf8"))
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
  const result = {
    ibisCorner: "typical",
    supplyImpedance: "ideal",
    ...settings,
  }
  const circuit = selectDielectricFrequency({
    circuit: circuitJson,
    supplied: settings.materials,
  })
  result.materials = stackupMaterials({
    circuit,
    supplied: settings.materials,
  })
  return { settings: result, circuitJson: circuit }
}
