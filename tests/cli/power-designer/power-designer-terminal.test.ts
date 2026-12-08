import { expect, test } from "bun:test"
import { addPowerReference } from "tests/fixtures/add-power-reference"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("power-designer prints the chip, operating limits, reference and repository", async () => {
  const fixture = await getCliTestFixture()
  const reference = addPowerReference(fixture)
  const result = await fixture.runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1",
  )
  expect(result.exitCode).toBe(0)
  expect(result.stderr).toBe("")
  expect(
    result.stdout.replaceAll(
      reference.release.package_release_id,
      "<release-id>",
    ),
  ).toMatchInlineSnapshot(`
    "TEST-REGULATOR · 3.3 V · 4–12 V input · up to 1 A
    https://tscircuit.com/new-author/previously-unknown-regulator?package_release_id=<release-id>&preview_file=dist%2F3.3%2Fcircuit.json#schematic
    Repository: https://github.com/test-author/power-designs (buck/index.circuit.tsx)
    "
  `)
}, 20_000)
