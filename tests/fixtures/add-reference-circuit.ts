import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import type { CliTestFixture } from "./get-cli-test-fixture"

export async function addReferenceCircuit(fixture: CliTestFixture) {
  const fixtureDir = path.join(import.meta.dir, "power-design/buck-reference")
  const pkg = fixture.registryDb.addPackage({
    ...fixture.registryDb.packages[0],
    name: "testuser/buck-reference",
    description: "Power reference circuit",
    is_public: true,
    is_private: false,
    is_unlisted: false,
    reference_design_chip_names: ["TPS5430", "LM358"],
  })
  // The fake registry's default sequential IDs do not satisfy its UUID routes.
  pkg.package_id = "00000000-0000-4000-8000-000000000008"
  const release = fixture.registryDb.addPackageRelease({
    ...fixture.registryDb.packageReleases[0],
    package_id: pkg.package_id,
    version: "1.0.0",
  })
  release.package_release_id = "10000000-0000-4000-8000-000000000008"
  pkg.last_built_release_id = release.package_release_id
  pkg.latest_package_release_id = release.package_release_id
  const entries = await readdir(fixtureDir, {
    recursive: true,
    withFileTypes: true,
  })
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const relativePath = path
      .relative(fixtureDir, path.join(entry.parentPath, entry.name))
      .split(path.sep)
      .join("/")
    fixture.registryDb.addPackageFile({
      package_release_id: release.package_release_id,
      file_path: `dist/${relativePath}`,
      content_text: await readFile(path.join(fixtureDir, relativePath), "utf8"),
      is_text: true,
      content_mimetype: relativePath.endsWith(".json")
        ? "application/json"
        : "text/plain",
      created_at: "2026-01-01T00:00:00.000Z",
    })
  }
}
