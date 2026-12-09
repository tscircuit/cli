import path from "node:path"
import type { PackageFile } from "@tscircuit/fake-snippets/schema"
import type { KyInstance } from "ky"
import { getReferenceSourceDependencies } from "./get-reference-source-dependencies"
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
  const packageFilePaths = new Set<string>()
  if (configuration.sourcePath) {
    const { package_files } = await ky
      .get("package_files/list", {
        searchParams: { package_release_id: reference.package_release_id },
      })
      .json<{ package_files: Pick<PackageFile, "file_path">[] }>()
    for (const { file_path } of package_files) packageFilePaths.add(file_path)
  }
  const files: { file_path: string; content: Buffer }[] = []
  const visited = new Set<string>()
  for (const file_path of file_paths) {
    if (visited.has(file_path)) continue
    visited.add(file_path)
    if (
      path.posix.isAbsolute(file_path) ||
      file_path.includes("\\") ||
      file_path
        .split("/")
        .some((segment) => segment === ".." || segment.includes(":"))
    )
      throw new Error(`Invalid published dependency path: ${file_path}`)
    let content: Buffer
    try {
      content = Buffer.from(
        await ky
          .get("package_files/download", {
            searchParams: {
              package_release_id: reference.package_release_id,
              file_path,
            },
          })
          .arrayBuffer(),
      )
    } catch (error) {
      if (error instanceof Error && "status" in error && error.status === 404)
        throw new Error(`Published artifact not found: ${file_path}`)
      throw error
    }
    const content_text = content.toString("utf8")
    if (
      (file_path === configuration.circuitJsonPath ||
        file_path === configuration.sourcePath) &&
      !content_text.trim()
    )
      throw new Error(`Published artifact is empty: ${file_path}`)
    if (
      file_path === configuration.circuitJsonPath &&
      !Array.isArray(JSON.parse(content_text))
    )
      throw new Error("Published Circuit JSON must be an array")
    files.push({ file_path: `${reference.name}/${file_path}`, content })
    if (/\.[cm]?[jt]sx?$/.test(file_path))
      file_paths.push(
        ...getReferenceSourceDependencies({
          file_path,
          content_text,
          packageFilePaths,
        }),
      )
  }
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
            `${reference.name}/${configuration.sourcePath}`,
          )
        : null,
      circuit_json_file: getOutputFilePath(
        outputDir,
        `${reference.name}/${configuration.circuitJsonPath}`,
      ),
      reference_url: `https://tscircuit.com/${reference.name}?${selection}#schematic`,
    },
  }
}
