import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("no declarations are reported as unverified rather than passing firmware checks", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const entry = path.join(tmpDir, "empty.circuit.json")
  await writeFile(entry, "[]")
  const result = await runCommand(`tsci check firmware ${entry}`)
  expect(result.exitCode).toBe(1)
  expect(result.stderr).toContain("Compatibility is not verified")
}, 30000)
