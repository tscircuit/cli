import { randomUUID } from "node:crypto"
import type { PackagePowerMetadata } from "lib/power-designer/read-package-power-metadata"
import type { CliTestFixture } from "./get-cli-test-fixture"

export function addPowerReference(
  fixture: CliTestFixture,
  name = "new-author/previously-unknown-regulator",
) {
  const pkg = fixture.registryDb.addPackage({
    ...fixture.registryDb.packages[0],
    name,
    description: "A published power reference",
    is_public: true,
    is_private: false,
    is_unlisted: false,
    reference_design_chip_names: ["TEST-REGULATOR"],
  })
  // The registry routes require UUIDs; the fake's generated IDs are sequential.
  pkg.package_id = randomUUID()
  const release = fixture.registryDb.addPackageRelease({
    ...fixture.registryDb.packageReleases[0],
    package_id: pkg.package_id,
    version: "1.0.0",
  })
  release.package_release_id = randomUUID()
  pkg.last_built_release_id = release.package_release_id
  pkg.latest_package_release_id = release.package_release_id
  const metadata: PackagePowerMetadata = {
    version: 1,
    chip: "TEST-REGULATOR",
    datasheetUrl: "https://example.com/datasheet.pdf",
    sourceUrl: "https://example.com/reference.pdf",
    repository: {
      url: "https://github.com/test-author/power-designs",
      path: "buck/index.circuit.tsx",
    },
    inputMinVolts: 4,
    inputMaxVolts: 12,
    outputVolts: 3.3,
    maxLoadAmps: 1,
    configurations: [1.8, 3.3].map((outputVolts) => ({
      inputMinVolts: 4,
      inputMaxVolts: 12,
      outputVolts,
      maxLoadAmps: 1,
      values: { outputVoltage: outputVolts },
      circuitJsonPath: `dist/${outputVolts}/circuit.json`,
      sourcePath: `dist/${outputVolts}/index.tsx`,
    })),
  }
  const file = fixture.registryDb.addPackageFile({
    package_release_id: release.package_release_id,
    file_path: "dist/power-reference.json",
    content_text: JSON.stringify(metadata),
    is_text: true,
    content_mimetype: "application/json",
    created_at: new Date().toISOString(),
  })
  return { pkg, release, metadata, file }
}
