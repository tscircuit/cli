import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { regulatorCircuit } from "../../fixtures/firmware-automatic/regulator-circuit"

test("placement checks stay local while firmware checks refresh chip requirements", async () => {
  let requests = 0
  const server = Bun.serve({
    port: 0,
    fetch: () => {
      requests++
      return new Response(null, { status: 503 })
    },
  })
  try {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { TSCIRCUIT_DATASHEET_API_BASE_URL: server.url.toString() },
    })
    const entry = join(tmpDir, "regulator.circuit.json")
    await writeFile(entry, JSON.stringify(regulatorCircuit()))
    expect((await runCommand(`tsci check placement ${entry}`)).exitCode).toBe(0)
    expect(requests).toBe(0)
    expect((await runCommand(`tsci check firmware ${entry}`)).exitCode).toBe(0)
    expect(requests).toBe(1)
  } finally {
    server.stop(true)
  }
}, 30000)
