import { expect, test } from "bun:test"
import { addPowerReference } from "tests/fixtures/add-power-reference"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("power-designer JSON includes the published configuration and exact release handoff links", async () => {
  const fixture = await getCliTestFixture()
  const reference = addPowerReference(fixture)
  const result = await fixture.runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1 --json",
  )
  expect(result.exitCode).toBe(0)
  expect(result.stderr).toBe("")
  expect(JSON.parse(result.stdout).results[0].package_release_id).toBe(
    reference.release.package_release_id,
  )
  expect(
    JSON.parse(
      result.stdout.replaceAll(
        reference.release.package_release_id,
        "<release-id>",
      ),
    ),
  ).toMatchInlineSnapshot(`
    {
      "chip_name": null,
      "results": [
        {
          "chip_name": "TEST-REGULATOR",
          "configuration": {
            "outputVoltage": 3.3,
          },
          "datasheet_url": "https://example.com/datasheet.pdf",
          "design_source_url": "https://example.com/reference.pdf",
          "limits": {
            "input_max_volts": 12,
            "input_min_volts": 4,
            "max_load_amps": 1,
            "output_volts": 3.3,
          },
          "package_name": "new-author/previously-unknown-regulator",
          "package_release_id": "<release-id>",
          "reference_url": "https://tscircuit.com/new-author/previously-unknown-regulator?package_release_id=<release-id>&preview_file=dist%2F3.3%2Fcircuit.json#schematic",
          "repository_path": "buck/index.circuit.tsx",
          "repository_url": "https://github.com/test-author/power-designs",
          "tsx_url": "https://tscircuit.com/new-author/previously-unknown-regulator/blob/dist/3.3/index.tsx?package_release_id=<release-id>",
        },
      ],
      "schema_version": 1,
      "search_query": "power reference",
    }
  `)

  const alternate = await fixture.runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 1.8 --load 1 --json",
  )
  expect(alternate.exitCode).toBe(0)
  const { results } = JSON.parse(alternate.stdout)
  expect(results[0].configuration).toEqual({ outputVoltage: 1.8 })
  expect(
    new URL(results[0].reference_url).searchParams.get("preview_file"),
  ).toBe("dist/1.8/circuit.json")
  expect(results[0].tsx_url).toBe(
    `https://tscircuit.com/new-author/previously-unknown-regulator/blob/dist/1.8/index.tsx?package_release_id=${reference.release.package_release_id}`,
  )
}, 20_000)
