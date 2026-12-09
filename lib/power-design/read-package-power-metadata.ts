import {
  readPowerRequirements,
  type PowerRequirements,
} from "./power-requirements"

export interface PackagePowerMetadata {
  version: 1
  chip: string
  configurations: (PowerRequirements & {
    values?: Record<string, string | number | boolean>
    circuitJsonPath: string
    sourcePath?: string
  })[]
}

function readArtifactPath(artifactPath: string) {
  if (
    typeof artifactPath !== "string" ||
    !/^dist\/[a-zA-Z0-9_./-]+$/.test(artifactPath) ||
    artifactPath.split("/").includes("..")
  )
    throw new Error("Expected a release artifact path")
  return artifactPath
}

export function readPackagePowerMetadata(content_text: string) {
  let published: PackagePowerMetadata
  try {
    published = JSON.parse(content_text) as PackagePowerMetadata
  } catch {
    throw new Error("Invalid published reference metadata JSON")
  }
  if (!published || typeof published !== "object" || Array.isArray(published))
    throw new Error("Expected a published JSON object")
  const { chip, configurations } = published
  if (
    published.version !== 1 ||
    typeof chip !== "string" ||
    !chip.trim() ||
    !Array.isArray(configurations) ||
    !configurations.length
  )
    throw new Error("Invalid published power metadata")
  return {
    chip,
    configurations: configurations.map((configuration) => {
      if (
        !configuration ||
        typeof configuration !== "object" ||
        Array.isArray(configuration)
      )
        throw new Error("Expected a published configuration object")
      const { values } = configuration
      if (
        values !== undefined &&
        (!values ||
          typeof values !== "object" ||
          Array.isArray(values) ||
          Object.values(values).some(
            (quantity) =>
              typeof quantity !== "string" &&
              typeof quantity !== "boolean" &&
              !(typeof quantity === "number" && Number.isFinite(quantity)),
          ))
      )
        throw new Error("Invalid published configuration values")
      return {
        ...readPowerRequirements(configuration),
        values,
        circuitJsonPath: readArtifactPath(configuration.circuitJsonPath),
        ...(configuration.sourcePath === undefined
          ? {}
          : { sourcePath: readArtifactPath(configuration.sourcePath) }),
      }
    }),
  }
}
