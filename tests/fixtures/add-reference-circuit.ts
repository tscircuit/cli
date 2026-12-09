import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import type { PackagePowerMetadata } from "lib/power-design/read-package-power-metadata"
import type { CliTestFixture } from "./get-cli-test-fixture"

export async function addReferenceCircuit(
  fixture: CliTestFixture,
  {
    name = "testuser/buck-reference",
    files = {},
    is_private = false,
    is_unlisted = false,
    is_unbuilt = false,
    is_unassociated = false,
  }: {
    name?: string
    files?: Record<string, string | Buffer | null>
    is_private?: boolean
    is_unlisted?: boolean
    is_unbuilt?: boolean
    is_unassociated?: boolean
  } = {},
) {
  const fixtureDir = path.join(import.meta.dir, "power-design/buck-reference")
  const metadata = JSON.parse(
    await readFile(path.join(fixtureDir, "power-reference.json"), "utf8"),
  ) as PackagePowerMetadata
  const pkg = fixture.registryDb.addPackage({
    ...fixture.registryDb.packages[0],
    name,
    description: "Power reference circuit",
    is_public: !is_private,
    is_private,
    is_unlisted,
    reference_design_chip_names: is_unassociated ? [] : [metadata.chip],
  })
  // The fake registry's default sequential IDs do not satisfy its UUID routes.
  const ordinal = String(fixture.registryDb.packages.length).padStart(12, "0")
  pkg.package_id = `00000000-0000-4000-8000-${ordinal}`
  const release = fixture.registryDb.addPackageRelease({
    ...fixture.registryDb.packageReleases[0],
    package_id: pkg.package_id,
    version: "1.0.0",
  })
  release.package_release_id = `10000000-0000-4000-8000-${ordinal}`
  pkg.last_built_release_id = is_unbuilt ? null : release.package_release_id
  pkg.latest_package_release_id = release.package_release_id
  const entries = await readdir(fixtureDir, {
    recursive: true,
    withFileTypes: true,
  })
  const publishedFiles: Record<string, string | Buffer | null> = {}
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const relativePath = path
      .relative(fixtureDir, path.join(entry.parentPath, entry.name))
      .split(path.sep)
      .join("/")
    publishedFiles[`dist/${relativePath}`] = await readFile(
      path.join(fixtureDir, relativePath),
      "utf8",
    )
  }
  for (const [file_path, content] of Object.entries({
    ...publishedFiles,
    ...files,
  })) {
    if (content === null) continue
    fixture.registryDb.addPackageFile({
      package_release_id: release.package_release_id,
      file_path,
      ...(typeof content === "string"
        ? { content_text: content }
        : { content_bytes: content }),
      is_text: typeof content === "string",
      content_mimetype:
        typeof content !== "string"
          ? "application/octet-stream"
          : file_path.endsWith(".json")
            ? "application/json"
            : "text/plain",
      created_at: "2026-01-01T00:00:00.000Z",
    })
  }
}
