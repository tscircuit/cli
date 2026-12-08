import path from "node:path"
import type { KyInstance } from "ky"
import { getPackageFileText } from "lib/registry-api/get-package-file-text"
import type { matchPowerReferences } from "./match-power-references"

function getOutputFilePath(outputDir: string, artifactPath: string) {
  return path
    .relative(process.cwd(), path.join(outputDir, artifactPath))
    .split(path.sep)
    .join("/")
}

export async function getReferenceCircuitFiles(
  {
    match,
    outputDir,
  }: {
    match: ReturnType<typeof matchPowerReferences>[number]
    outputDir: string
  },
  ky: KyInstance,
) {
  const { reference, configuration } = match
  if (
    !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(
      reference.name,
    )
  )
    throw new Error("Invalid reference circuit name")
  const file_paths = [
    configuration.circuitJsonPath,
    ...(configuration.sourcePath ? [configuration.sourcePath] : []),
  ]
  const files = await Promise.all(
    file_paths.map(async (file_path) => {
      let content_text: string
      try {
        content_text = await getPackageFileText(
          { package_release_id: reference.package_release_id, file_path },
          ky,
        )
      } catch (error) {
        if (error instanceof Error && "status" in error && error.status === 404)
          throw new Error(`Published artifact not found: ${file_path}`)
        throw error
      }
      if (!content_text.trim())
        throw new Error(`Published artifact is empty: ${file_path}`)
      if (
        file_path === configuration.circuitJsonPath &&
        !Array.isArray(JSON.parse(content_text))
      )
        throw new Error("Published Circuit JSON must be an array")
      return {
        file_path: `${reference.name}/${file_path.slice("dist/".length)}`,
        content_text,
      }
    }),
  )
  const selection = new URLSearchParams({
    package_release_id: reference.package_release_id,
    preview_file: configuration.circuitJsonPath,
  })
  return {
    files,
    circuit: {
      chip_name: reference.chip,
      input_min_volts: configuration.inputMinVolts,
      input_max_volts: configuration.inputMaxVolts,
      output_volts: configuration.outputVolts,
      max_load_amps: configuration.maxLoadAmps,
      configuration: configuration.values,
      source_file: configuration.sourcePath
        ? getOutputFilePath(
            outputDir,
            `${reference.name}/${configuration.sourcePath.slice("dist/".length)}`,
          )
        : null,
      circuit_json_file: getOutputFilePath(
        outputDir,
        `${reference.name}/${configuration.circuitJsonPath.slice("dist/".length)}`,
      ),
      reference_url: `https://tscircuit.com/${reference.name}?${selection}#schematic`,
    },
  }
}
