import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { regulatorCircuit } from "../../fixtures/firmware-automatic/regulator-circuit"

test("metadata failures use honest unnamed labels rather than generated component names", async () => {
  const server = Bun.serve({
    port: 0,
    fetch: () => new Response(null, { status: 503 }),
  })
  try {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { TSCIRCUIT_DATASHEET_API_BASE_URL: server.url.toString() },
    })
    const circuit = regulatorCircuit()
    const regulator = circuit.find(
      (element) => element.type === "source_component" && element.name === "U1",
    )!
    if (regulator.type !== "source_component") throw new Error("Missing U1")
    regulator.name = regulator.source_component_id
    const entry = join(tmpDir, "unnamed.circuit.json")
    await writeFile(entry, JSON.stringify(circuit))
    const result = await runCommand(`tsci check firmware ${entry}`)
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("unnamed chip (TPS63001DRCR)")
    expect(result.stdout).not.toContain(`${regulator.source_component_id} (`)
  } finally {
    server.stop(true)
  }
}, 30000)
