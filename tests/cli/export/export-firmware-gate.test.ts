import { expect, test } from "bun:test"
import { access, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { firmwareReferenceJson } from "../../fixtures/firmware-reference-json"

test("Gerber export cannot bypass firmware checks using prebuilt JSON", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const entry = path.join(tmpDir, "reference.circuit.json")
  const output = path.join(tmpDir, "reference-gerbers.zip")
  await writeFile(entry, JSON.stringify(firmwareReferenceJson()))
  const result = await runCommand(
    `tsci export ${entry} --format gerbers --output ${output}`,
  )
  expect(result.exitCode).toBe(1)
  expect(result.stderr).toContain("Gerber export blocked")
  expect(
    await access(output).then(
      () => true,
      () => false,
    ),
  ).toBe(false)
}, 30000)
