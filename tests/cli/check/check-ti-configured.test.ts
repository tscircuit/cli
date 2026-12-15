import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("existing configured TI pin attributes pass without a separate firmware plan", async () => {
  const server = Bun.serve({
    port: 0,
    fetch: () => new Response(null, { status: 404 }),
  })
  try {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { TSCIRCUIT_DATASHEET_API_BASE_URL: server.url.toString() },
    })
    const entry = join(tmpDir, "configured.circuit.json")
    await writeFile(
      entry,
      await readFile(
        new URL(
          "../../fixtures/firmware-automatic/configured-cc2340.circuit.json.txt",
          import.meta.url,
        ),
      ),
    )
    const result = await runCommand(`tsci check netlist ${entry}`)
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("Warnings: 0")
    expect(result.stdout).toContain("Errors: 0")
    const circuit: AnyCircuitElement[] = JSON.parse(
      await readFile(entry, "utf8"),
    )
    const missingDirection = circuit.map((pin) => {
      if (pin.type !== "source_port" || pin.pin_number !== 5) return pin
      const { is_output, ...unconfiguredPin } = pin
      return unconfiguredPin
    })
    await writeFile(entry, JSON.stringify(missingDirection))
    const warning = await runCommand(`tsci check netlist ${entry}`)
    expect(warning.exitCode).toBe(0)
    expect(warning.stdout).toContain("GPIO direction is missing")
    expect(warning.stdout).toContain("Errors: 0")
    await writeFile(
      entry,
      JSON.stringify(
        circuit.map((element) =>
          element.type === "source_component"
            ? { ...element, do_not_place: true }
            : element,
        ),
      ),
    )
    const unpopulated = await runCommand(`tsci check netlist ${entry}`)
    expect(unpopulated.exitCode).toBe(0)
    expect(unpopulated.stdout).toContain("Warnings: 0")
  } finally {
    server.stop(true)
  }
}, 30000)
