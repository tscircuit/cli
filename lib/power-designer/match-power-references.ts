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
      .map((configuration) => {
        const selection = new URLSearchParams({
          package_release_id: reference.package_release_id,
          preview_file: configuration.circuitJsonPath,
        })
        const packageUrl = `https://tscircuit.com/${reference.name}`
        return {
          chip_name: reference.chip,
          package_name: reference.name,
          package_release_id: reference.package_release_id,
          configuration: configuration.values,
          limits: {
            input_min_volts: configuration.inputMinVolts,
            input_max_volts: configuration.inputMaxVolts,
            output_volts: configuration.outputVolts,
            max_load_amps: configuration.maxLoadAmps,
          },
          reference_url: `${packageUrl}?${selection}#schematic`,
          tsx_url: configuration.sourcePath
            ? `${packageUrl}/blob/${configuration.sourcePath.split("/").map(encodeURIComponent).join("/")}?package_release_id=${reference.package_release_id}`
            : null,
          datasheet_url: reference.datasheetUrl,
          design_source_url: reference.sourceUrl,
          repository_url: reference.repository?.url ?? null,
          repository_path: reference.repository?.path ?? null,
        }
      }),
  )
}
