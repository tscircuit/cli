import {
  readPowerRequirements,
  type PowerRequirements,
} from "./power-requirements"

export interface PackagePowerMetadata extends PowerRequirements {
  version: 1
  chip: string
  datasheetUrl: string
  sourceUrl: string
  repository?: { url: string; path: string }
  configurations: (PowerRequirements & {
    values: Record<string, string | number | boolean>
    circuitJsonPath: string
    sourcePath?: string
  })[]
}

function readHttpUrl(url: string) {
  if (
    typeof url !== "string" ||
    !["http:", "https:"].includes(new URL(url).protocol)
  )
    throw new Error("Expected an HTTP or HTTPS URL")
  return url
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
  const published = JSON.parse(content_text) as PackagePowerMetadata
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
  const { repository } = published
  if (
    repository !== undefined &&
    (!repository ||
      typeof repository !== "object" ||
      Array.isArray(repository) ||
      typeof repository.path !== "string")
  )
    throw new Error("Expected a repository source path")
  return {
    ...readPowerRequirements(published),
    chip,
    datasheetUrl: readHttpUrl(published.datasheetUrl),
    sourceUrl: readHttpUrl(published.sourceUrl),
    ...(repository
      ? {
          repository: {
            url: readHttpUrl(repository.url),
            path: repository.path,
          },
        }
      : {}),
    configurations: configurations.map((configuration) => {
      if (
        !configuration ||
        typeof configuration !== "object" ||
        Array.isArray(configuration)
      )
        throw new Error("Expected a published configuration object")
      const { values } = configuration
      if (
        !values ||
        typeof values !== "object" ||
        Array.isArray(values) ||
        Object.values(values).some(
          (quantity) =>
            typeof quantity !== "string" &&
            typeof quantity !== "boolean" &&
            !(typeof quantity === "number" && Number.isFinite(quantity)),
        )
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
