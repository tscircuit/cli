import { expect, test } from "bun:test"
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("ordinary CLI checks catch missing pin choices on the original published pedometer", async () => {
  const server = Bun.serve({
    port: 0,
    fetch: () => new Response("", { status: 404 }),
  })
  try {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { TSCIRCUIT_DATASHEET_API_BASE_URL: server.url.toString() },
    })
    const entry = join(tmpDir, "pedometer.circuit.json")
    await writeFile(
      entry,
      await readFile(
        new URL(
          "../../fixtures/firmware-automatic/pedometer-v0.4.4.circuit.json.txt",
          import.meta.url,
        ),
      ),
    )
    const result = await runCommand(`tsci check netlist ${entry}`)
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("GPIO direction is missing")
    expect(result.stdout).toContain("U1_MCU pin")
    expect(result.stdout).not.toContain("source_port_")
  } finally {
    server.stop(true)
  }
}, 30000)
