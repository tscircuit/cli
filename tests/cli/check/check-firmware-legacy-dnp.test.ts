import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("legacy PCB-only population flags skip MCU validation and cannot count inactive requirements as verified", async () => {
  const server = Bun.serve({
    port: 0,
    fetch: () => new Response(null, { status: 503 }),
  })
  try {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { TSCIRCUIT_DATASHEET_API_BASE_URL: server.url.toString() },
    })
    const circuit: AnyCircuitElement[] = JSON.parse(
      await readFile(
        new URL(
          "../../fixtures/firmware-automatic/configured-cc2340.circuit.json.txt",
          import.meta.url,
        ),
        "utf8",
      ),
    )
    const port = circuit.find((element) => element.type === "source_port")!
    if (port.type !== "source_port") throw new Error("Missing MCU pin")
    port.requires_decoupling_capacitor = true
    circuit.push({
      type: "pcb_component",
      pcb_component_id: "legacy_mcu",
      source_component_id: "mcu",
      center: { x: 0, y: 0 },
      width: 4,
      height: 4,
      layer: "top",
      rotation: 0,
      do_not_place: true,
      obstructs_within_bounds: true,
    })
    const entry = join(tmpDir, "unpopulated.circuit.json")
    await writeFile(entry, JSON.stringify(circuit))
    expect((await runCommand(`tsci check netlist ${entry}`)).exitCode).toBe(0)
    const focused = await runCommand(`tsci check firmware ${entry}`)
    expect(focused.exitCode).toBe(0)
    expect(focused.stdout).toContain("Compatibility is not verified")
  } finally {
    server.stop(true)
  }
}, 30000)
