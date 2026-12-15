import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("malformed Circuit JSON still fails firmware checks and Gerber export", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const entry = join(tmpDir, "invalid.circuit.json")
  await writeFile(entry, "[invalid json")
  for (const command of [
    "check",
    "check netlist",
    "check firmware",
    "build",
    "export",
  ]) {
    const args = command === "export" ? " --format gerbers" : ""
    const result = await runCommand(`tsci ${command} ${entry}${args}`)
    expect(result.exitCode).toBe(1)
    expect(result.stdout + result.stderr).toContain("JSON")
  }
}, 30000)
