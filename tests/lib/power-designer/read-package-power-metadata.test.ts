import { expect, test } from "bun:test"
import { readPackagePowerMetadata } from "lib/power-designer/read-package-power-metadata"

test("published limits and handoff paths are checked before matching", () => {
  const limits = {
    inputMinVolts: 4,
    inputMaxVolts: 12,
    outputVolts: 3.3,
    maxLoadAmps: 1,
  }
  const configuration = {
    ...limits,
    values: { outputVoltage: 3.3 },
    circuitJsonPath: "dist/3v3/circuit.json",
    sourcePath: "dist/3v3/index.tsx",
  }
  const published = {
    version: 1,
    ...limits,
    chip: "TEST-REGULATOR",
    datasheetUrl: "https://example.com/datasheet.pdf",
    sourceUrl: "https://example.com/reference.pdf",
    configurations: [configuration],
  }
  expect(
    readPackagePowerMetadata(JSON.stringify(published)).configurations[0],
  ).toEqual(configuration)
  for (const invalid of [
    { ...published, maxLoadAmps: true },
    { ...published, inputMinVolts: 13 },
    { ...published, sourceUrl: "javascript:alert(1)" },
    { ...published, configurations: [{ ...configuration, maxLoadAmps: -1 }] },
    {
      ...published,
      configurations: [
        { ...configuration, sourcePath: "dist/../../outside.tsx" },
      ],
    },
    {
      ...published,
      configurations: [{ ...configuration, values: { outputVoltage: {} } }],
    },
  ]) {
    expect(() => readPackagePowerMetadata(JSON.stringify(invalid))).toThrow()
  }
})
