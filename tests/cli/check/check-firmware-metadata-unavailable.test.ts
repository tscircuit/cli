import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { regulatorCircuit } from "../../fixtures/firmware-automatic/regulator-circuit"

test("failed metadata lookup cannot silently approve hardware compatibility", async () => {
  const server = Bun.serve({
    port: 0,
    fetch: () => new Response("unavailable", { status: 503 }),
  })
  try {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { TSCIRCUIT_DATASHEET_API_BASE_URL: server.url.toString() },
    })
    const entry = join(tmpDir, "regulator.circuit.json")
    await writeFile(entry, JSON.stringify(regulatorCircuit()))
    for (const command of ["check", "check firmware"]) {
      const result = await runCommand(`tsci ${command} ${entry}`)
      expect(result.exitCode).toBe(1)
      expect(result.stdout).toContain("compatibility remains unverified")
    }
  } finally {
    server.stop(true)
  }
}, 30000)
