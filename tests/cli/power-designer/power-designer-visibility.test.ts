import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { addPowerReference } from "tests/fixtures/add-power-reference"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("power-designer only discovers public built references and chip lookup bypasses the search query", async () => {
  const fixture = await getCliTestFixture({
    preload: resolve("tests/fixtures/power-reference-api-preload.ts"),
  })
  const visible = addPowerReference(fixture)
  addPowerReference(fixture, "other-author/private-reference").pkg.is_private =
    true
  addPowerReference(
    fixture,
    "other-author/unlisted-reference",
  ).pkg.is_unlisted = true
  addPowerReference(
    fixture,
    "other-author/unbuilt-reference",
  ).pkg.last_built_release_id = null
  addPowerReference(
    fixture,
    "other-author/unassociated-reference",
  ).pkg.reference_design_chip_names = []
  const unsupported = addPowerReference(
    fixture,
    "other-author/ordinary-package",
  )
  fixture.registryDb.deletePackageFile(unsupported.file.package_file_id)
  const result = await fixture.runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1 --json",
  )
  expect(result.exitCode).toBe(0)
  expect(result.stderr).toBe("")
  const searched = JSON.parse(result.stdout)
  expect(
    searched.results.map(
      (match: { package_name: string }) => match.package_name,
    ),
  ).toEqual([visible.pkg.name])
  expect(searched.errors).toBeUndefined()

  await writeFile(
    join(fixture.tmpDir, "power-reference-fixture.json"),
    JSON.stringify({ unavailable: true }),
  )
  const byChip = await fixture.runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1 --chip test-regulator --query= --json",
  )
  expect(byChip.exitCode).toBe(0)
  expect(byChip.stderr).toBe("")
  const selected = JSON.parse(byChip.stdout)
  expect(selected.chip_name).toBe("test-regulator")
  expect(selected.search_query).toBeNull()
  expect(selected.results).toEqual(searched.results)
  expect(selected.errors).toBeUndefined()
}, 20_000)
