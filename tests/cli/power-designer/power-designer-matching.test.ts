import { expect, test } from "bun:test"
import { addPowerReference } from "tests/fixtures/add-power-reference"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("power-designer respects every published operating limit and reads release updates", async () => {
  const fixture = await getCliTestFixture()
  const reference = addPowerReference(fixture)
  for (const command of [
    "tsci power-designer --vin-min 3.99 --vin-max 12 --vout 3.3 --load 1 --json",
    "tsci power-designer --vin-min 4 --vin-max 12.01 --vout 3.3 --load 1 --json",
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.31 --load 1 --json",
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1.001 --json",
  ]) {
    const result = await fixture.runCommand(command)
    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe("")
    expect(JSON.parse(result.stdout).results).toEqual([])
  }
  reference.file.content_text = JSON.stringify({
    ...reference.metadata,
    configurations: reference.metadata.configurations.map((configuration) => ({
      ...configuration,
      maxLoadAmps: 0.5,
    })),
  })
  const updated = await fixture.runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1",
  )
  expect(updated.exitCode).toBe(0)
  expect(updated.stderr).toBe("")
  expect(updated.stdout).toMatchInlineSnapshot(`
    "No matching published configuration in the loaded registry references.
    "
  `)
}, 30_000)
