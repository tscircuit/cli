import { expect, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { join, resolve } from "node:path"
import { writeFile } from "node:fs/promises"
import type { CliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getPowerReferenceFixture } from "tests/fixtures/get-power-reference-fixture"

const command =
  "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1 --json"

function addReference(fixture: CliTestFixture) {
  const { package_id: _, ...template } = fixture.registryDb.packages[0]
  const name = `new-author/board-${randomUUID()}`
  const pkg = fixture.registryDb.addPackage({
    ...template,
    name,
    description: "A published power reference",
    is_public: true,
    is_private: false,
    is_unlisted: false,
    reference_design_chip_names: ["TEST-REGULATOR"],
  })
  pkg.package_id = randomUUID()
  const { package_release_id: __, ...releaseTemplate } =
    fixture.registryDb.packageReleases[0]
  const release = fixture.registryDb.addPackageRelease({
    ...releaseTemplate,
    package_id: pkg.package_id,
    version: "1.0.0",
  })
  release.package_release_id = randomUUID()
  pkg.last_built_release_id = release.package_release_id
  pkg.latest_package_release_id = release.package_release_id
  const metadata = {
    version: 1,
    chip: "TEST-REGULATOR",
    datasheetUrl: "https://example.com/datasheet.pdf",
    sourceUrl: "https://example.com/reference",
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
  return { pkg, release, metadata, file, name }
}

test("the named command discovers previously unknown registry packages and shares exact configurations", async () => {
  const fixture = await getPowerReferenceFixture()
  const reference = addReference(fixture)
  const result = await fixture.runCommand(command)
  expect(result.exitCode).toBe(0)
  expect(result.stderr).toBe("")
  const { results } = JSON.parse(result.stdout)
  expect(results).toHaveLength(1)
  expect(results[0].package_name).toBe(reference.name)
  expect(results[0].package_release_id).toBe(
    reference.release.package_release_id,
  )
  expect(results[0].configuration).toEqual({ outputVoltage: 3.3 })
  expect(
    new URL(results[0].reference_url).searchParams.get("preview_file"),
  ).toBe("dist/3.3/circuit.json")
  const alternate = await fixture.runCommand(
    command.replace("--vout 3.3", "--vout 1.8"),
  )
  expect(JSON.parse(alternate.stdout).results[0].configuration).toEqual({
    outputVoltage: 1.8,
  })
  const help = await fixture.runCommand("tsci power-designer --help")
  expect(help.stdout).toContain("tsci power-designer")
}, 20000)

test("uses current published limits with inclusive boundaries and returns an honest no-match", async () => {
  const fixture = await getPowerReferenceFixture()
  const reference = addReference(fixture)
  const exceeded = await fixture.runCommand(
    command.replace("--load 1", "--load 1.001"),
  )
  expect(exceeded.exitCode).toBe(0)
  expect(JSON.parse(exceeded.stdout).results).toEqual([])
  reference.file.content_text = JSON.stringify({
    ...reference.metadata,
    configurations: reference.metadata.configurations.map((configuration) => ({
      ...configuration,
      maxLoadAmps: 0.5,
    })),
  })
  const changed = await fixture.runCommand(command)
  expect(JSON.parse(changed.stdout).results).toEqual([])
  const invalid = await fixture.runCommand(
    command.replace("--vin-min 4", "--vin-min 13"),
  )
  expect(invalid.exitCode).toBe(2)
  expect(JSON.parse(invalid.stderr).error.error_code).toBe(
    "invalid_requirements",
  )
}, 20000)

test("excludes private, unlisted, unbuilt and unassociated packages and supports chip lookup", async () => {
  const fixture = await getPowerReferenceFixture()
  const visible = addReference(fixture)
  addReference(fixture).pkg.is_private = true
  addReference(fixture).pkg.is_unlisted = true
  addReference(fixture).pkg.last_built_release_id = null
  addReference(fixture).pkg.reference_design_chip_names = []
  const result = await fixture.runCommand(command)
  expect(
    JSON.parse(result.stdout).results.map(
      (match: { package_name: string }) => match.package_name,
    ),
  ).toEqual([visible.name])
  const byChip = await fixture.runCommand(`${command} --chip TEST-REGULATOR`)
  expect(byChip.exitCode).toBe(0)
  expect(
    JSON.parse(byChip.stdout).results.map(
      (match: { package_name: string }) => match.package_name,
    ),
  ).toEqual([visible.name])
}, 20000)

test("registry failures are errors rather than an empty successful match", async () => {
  const fixture = await getPowerReferenceFixture({
    preload: resolve("tests/fixtures/power-reference-api-preload.ts"),
  })
  await writeFile(
    join(fixture.tmpDir, "power-reference-fixture.json"),
    JSON.stringify({ unavailable: true }),
  )
  const result = await fixture.runCommand(command)
  expect(result.exitCode).toBe(1)
  expect(result.stdout).toBe("")
  expect(JSON.parse(result.stderr).error.error_code).toBe(
    "registry_unavailable",
  )
}, 20000)
