import { expect, test } from "bun:test"
import { addPowerReference } from "tests/fixtures/add-power-reference"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("a broken reference release is reported without discarding valid matches", async () => {
  const fixture = await getCliTestFixture()
  const good = addPowerReference(fixture)
  const broken = addPowerReference(fixture, "other-author/broken-reference")
  broken.file.content_text = JSON.stringify({ ...broken.metadata, version: 0 })
  const result = await fixture.runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1 --json",
  )
  expect(result.exitCode).toBe(0)
  expect(result.stderr).toBe("")
  const { results, errors } = JSON.parse(result.stdout)
  expect(
    results.map((match: { package_name: string }) => match.package_name),
  ).toEqual([good.pkg.name])
  expect(errors).toEqual([
    {
      package_name: "other-author/broken-reference",
      package_release_id: broken.release.package_release_id,
      error_code: "reference_unavailable",
      message: "Invalid published power metadata",
    },
  ])

  const terminal = await fixture.runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1",
  )
  expect(terminal.exitCode).toBe(0)
  expect(terminal.stdout).toContain(
    "https://tscircuit.com/new-author/previously-unknown-regulator?",
  )
  expect(
    terminal.stderr.replaceAll(
      broken.release.package_release_id,
      "<release-id>",
    ),
  ).toMatchInlineSnapshot(`
    "Failed to load other-author/broken-reference (<release-id>): Invalid published power metadata
    "
  `)
}, 20_000)
