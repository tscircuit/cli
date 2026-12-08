import { discoverPowerReferences } from "lib/power-designer/discover-power-references"
import { matchPowerReferences } from "lib/power-designer/match-power-references"
import { validatePowerRequirements } from "lib/power-designer/power-requirements"

export async function runPowerDesigner(options: {
  vinMin: string
  vinMax: string
  vout: string
  load: string
  query: string
  chip?: string
  json?: boolean
}) {
  const requirements = {
    inputMinVolts: Number(options.vinMin),
    inputMaxVolts: Number(options.vinMax),
    outputVolts: Number(options.vout),
    maxLoadAmps: Number(options.load),
  }
  const chip = options.chip?.trim()
  const query = options.query.trim()
  const requirementError = validatePowerRequirements(requirements)
  const optionError =
    options.chip !== undefined && !chip
      ? "Chip name must not be empty."
      : !chip && !query
        ? "Registry search query must not be empty."
        : null
  const message = requirementError ?? optionError
  if (message) {
    console.error(
      options.json
        ? JSON.stringify({
            error: {
              error_code: requirementError
                ? "invalid_requirements"
                : "invalid_options",
              message,
            },
          })
        : message,
    )
    process.exitCode = 2
    return
  }
  try {
    const { references, errors } = await discoverPowerReferences({
      query,
      chip,
    })
    const results = matchPowerReferences({ references, requirements })
    if (errors.length && !references.length) process.exitCode = 1
    if (options.json) {
      console.log(
        JSON.stringify(
          {
            schema_version: 1,
            search_query: chip ? null : query,
            chip_name: chip ?? null,
            results,
            ...(errors.length ? { errors } : {}),
          },
          null,
          2,
        ),
      )
      return
    }
    for (const error of errors)
      console.error(
        `Failed to load ${error.package_name} (${error.package_release_id}): ${error.message}`,
      )
    if (errors.length && !references.length) return
    if (!results.length) {
      console.log(
        "No matching published configuration in the loaded registry references.",
      )
      return
    }
    for (const match of results) {
      console.log(
        `${match.chip_name} · ${match.limits.output_volts} V · ${match.limits.input_min_volts}–${match.limits.input_max_volts} V input · up to ${match.limits.max_load_amps} A\n${match.reference_url}`,
      )
      if (match.repository_url)
        console.log(
          `Repository: ${match.repository_url} (${match.repository_path})`,
        )
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const failure = {
      error_code: "registry_unavailable",
      message,
    }
    console.error(options.json ? JSON.stringify({ error: failure }) : message)
    process.exitCode = 1
  }
}
