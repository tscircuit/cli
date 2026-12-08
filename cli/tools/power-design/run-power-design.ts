import { discoverPowerReferences } from "lib/power-design/discover-power-references"
import { matchPowerReferences } from "lib/power-design/match-power-references"
import { assertNewOutputDirectory } from "lib/power-design/assert-new-output-directory"
import { downloadReferenceCircuits } from "lib/power-design/download-reference-circuits"
import { formatReferenceCircuits } from "./format-reference-circuits"
import { validatePowerRequirements } from "lib/power-design/power-requirements"

export async function runPowerDesign(options: {
  vinMin: string
  vinMax: string
  vout: string
  load: string
  query: string
  output: string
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
        : !options.output.trim()
          ? "Output directory must not be empty."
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
    assertNewOutputDirectory(options.output)
    const { references, errors: discoveryErrors } =
      await discoverPowerReferences({ query, chip })
    const matches = matchPowerReferences({ references, requirements })
    const { reference_circuits, errors: downloadErrors } =
      await downloadReferenceCircuits({ matches, outputDir: options.output })
    const errors = [...discoveryErrors, ...downloadErrors]
    if (errors.length) process.exitCode = 1
    if (options.json) {
      console.log(
        JSON.stringify(
          { reference_circuits, ...(errors.length ? { errors } : {}) },
          null,
          2,
        ),
      )
      return
    }
    if (reference_circuits.length || !errors.length)
      console.log(formatReferenceCircuits(reference_circuits))
    for (const error of errors)
      console.error(`${error.reference_name}: ${error.message}`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const failure = {
      error_code: "power_design_failed",
      message,
    }
    console.error(options.json ? JSON.stringify({ error: failure }) : message)
    process.exitCode = 1
  }
}
