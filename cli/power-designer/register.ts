import type { Command } from "commander"
import { getRegistryApiKy } from "lib/registry-api/get-ky"
import { discoverPowerReferences } from "lib/power-designer/discover"
import { matchPowerReferences } from "lib/power-designer/match"
import { validatePowerRequirements } from "lib/power-designer/power-requirements"

export function registerPowerDesigner(program: Command) {
  program
    .command("power-designer")
    .description(
      "Find published power reference configurations matching electrical requirements",
    )
    .requiredOption("--vin-min <volts>", "Minimum input voltage")
    .requiredOption("--vin-max <volts>", "Maximum input voltage")
    .requiredOption("--vout <volts>", "Output voltage")
    .requiredOption("--load <amps>", "Maximum load current")
    .option("--query <query>", "Registry search query", "power reference")
    .option(
      "--chip <name>",
      "Discover the references associated with a specific chip",
    )
    .option("--json", "Output matches and their registry links as JSON")
    .action(
      async (options: {
        vinMin: string
        vinMax: string
        vout: string
        load: string
        query: string
        chip?: string
        json?: boolean
      }) => {
        let invalidRequirements = true
        try {
          const requirements = {
            inputMinVolts: Number(options.vinMin),
            inputMaxVolts: Number(options.vinMax),
            outputVolts: Number(options.vout),
            maxLoadAmps: Number(options.load),
          }
          const error = validatePowerRequirements(requirements)
          if (error) throw new Error(error)
          invalidRequirements = false
          const ky = getRegistryApiKy()
          const signal = AbortSignal.timeout(30_000)
          const references = await discoverPowerReferences({
            query: options.query,
            chip: options.chip,
            request: ({ route, body, searchParams }) =>
              (body
                ? ky.post(route, { json: body, signal })
                : ky.get(route, { searchParams, signal })
              ).json(),
            isNotFound: (error) =>
              error instanceof Error &&
              "status" in error &&
              error.status === 404,
          })
          const results = matchPowerReferences({ references, requirements })
          if (options.json)
            console.log(
              JSON.stringify(
                {
                  schema_version: 1,
                  search_query: options.chip ? null : options.query,
                  chip_name: options.chip ?? null,
                  results,
                },
                null,
                2,
              ),
            )
          else if (!results.length)
            console.log(
              "No matching published configuration in the registry search results.",
            )
          else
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
            error_code: invalidRequirements
              ? "invalid_requirements"
              : "registry_unavailable",
            message,
          }
          console.error(
            options.json ? JSON.stringify({ error: failure }) : message,
          )
          process.exitCode = invalidRequirements ? 2 : 1
        }
      },
    )
}
