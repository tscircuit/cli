import type { discoverPowerReferences } from "./discover-power-references"
import {
  validatePowerRequirements,
  type PowerRequirements,
} from "./power-requirements"

export function matchPowerReferences({
  references,
  requirements,
}: {
  references: Awaited<ReturnType<typeof discoverPowerReferences>>["references"]
  requirements: PowerRequirements
}) {
  const error = validatePowerRequirements(requirements)
  if (error) throw new Error(error)
  return references.flatMap((reference) =>
    reference.configurations
      .filter(
        (configuration) =>
          requirements.inputMinVolts >= configuration.inputMinVolts &&
          requirements.inputMaxVolts <= configuration.inputMaxVolts &&
          Math.abs(requirements.outputVolts - configuration.outputVolts) <=
            1e-9 &&
          requirements.maxLoadAmps <= configuration.maxLoadAmps,
      )
      .map((configuration) => ({ reference, configuration })),
  )
}
