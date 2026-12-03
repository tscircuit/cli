import { readPowerRequirements } from "./power-requirements"

function readObject(published: unknown): Record<string, unknown> {
  if (!published || typeof published !== "object" || Array.isArray(published))
    throw new Error("Expected a published JSON object")
  return published as Record<string, unknown>
}

function readHttpUrl(published: unknown) {
  if (
    typeof published !== "string" ||
    !["http:", "https:"].includes(new URL(published).protocol)
  )
    throw new Error("Expected an HTTP or HTTPS URL")
  return published
}

function readArtifactPath(published: unknown) {
  if (
    typeof published !== "string" ||
    !/^dist\/[a-zA-Z0-9_./-]+$/.test(published) ||
    published.split("/").includes("..")
  )
    throw new Error("Expected a release artifact path")
  return published
}

export function readPackagePowerMetadata(content_text: string) {
  const published = readObject(JSON.parse(content_text))
  const { chip, configurations } = published
  if (
    published.version !== 1 ||
    typeof chip !== "string" ||
    !chip.trim() ||
    !Array.isArray(configurations) ||
    !configurations.length
  )
    throw new Error("Invalid published power metadata")
  const repository =
    published.repository === undefined
      ? undefined
      : readObject(published.repository)
  if (repository && typeof repository.path !== "string")
    throw new Error("Expected a repository source path")
  return {
    ...readPowerRequirements(published),
    chip,
    datasheetUrl: readHttpUrl(published.datasheetUrl),
    sourceUrl: readHttpUrl(published.sourceUrl),
    ...(repository && typeof repository.path === "string"
      ? {
          repository: {
            url: readHttpUrl(repository.url),
            path: repository.path,
          },
        }
      : {}),
    configurations: configurations.map((configuration: unknown) => {
      const variant = readObject(configuration)
      const values = readObject(variant.values)
      if (
        Object.values(values).some(
          (quantity) =>
            typeof quantity !== "string" &&
            typeof quantity !== "boolean" &&
            !(typeof quantity === "number" && Number.isFinite(quantity)),
        )
      )
        throw new Error("Invalid published configuration values")
      return {
        ...readPowerRequirements(variant),
        values,
        circuitJsonPath: readArtifactPath(variant.circuitJsonPath),
        ...(variant.sourcePath === undefined
          ? {}
          : { sourcePath: readArtifactPath(variant.sourcePath) }),
      }
    }),
  }
}
