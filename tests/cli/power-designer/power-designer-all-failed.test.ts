import { expect, test } from "bun:test"
import { addPowerReference } from "tests/fixtures/add-power-reference"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("power-designer fails rather than reporting no match when every reference fails to load", async () => {
  const fixture = await getCliTestFixture()
  const broken = addPowerReference(fixture)
  broken.file.content_text = "{invalid JSON"
  const result = await fixture.runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1 --json",
  )
  expect(result.exitCode).toBe(1)
  expect(result.stderr).toBe("")
  const { results, errors } = JSON.parse(result.stdout)
  expect(results).toEqual([])
  expect(errors).toHaveLength(1)
  expect(errors[0].package_name).toBe(broken.pkg.name)
  expect(errors[0].error_code).toBe("reference_unavailable")
  expect(errors[0].message).toContain("JSON")

  const terminal = await fixture.runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1",
  )
  expect(terminal.exitCode).toBe(1)
  expect(terminal.stdout).toBe("")
  expect(terminal.stderr).toContain(broken.pkg.name)
  expect(terminal.stderr).toContain(broken.release.package_release_id)
}, 20_000)
