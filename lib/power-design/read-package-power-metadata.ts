import {
  readPowerRequirements,
  type PowerRequirements,
} from "./power-requirements"

export interface PackagePowerMetadata {
  version: 1
  configurations: (PowerRequirements & {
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
  const { configurations } = published
  if (
    published.version !== 1 ||
    !Array.isArray(configurations) ||
    !configurations.length
  )
    throw new Error("Invalid published power metadata")
  return {
    configurations: configurations.map((configuration) => {
      if (
        !configuration ||
        typeof configuration !== "object" ||
        Array.isArray(configuration)
      )
        throw new Error("Expected a published configuration object")
      return {
        ...readPowerRequirements(configuration),
        circuitJsonPath: readArtifactPath(configuration.circuitJsonPath),
        ...(configuration.sourcePath === undefined
          ? {}
          : { sourcePath: readArtifactPath(configuration.sourcePath) }),
      }
    }),
  }
}
