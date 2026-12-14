import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import {
  regulatorCircuit,
  outputCapacitor,
} from "../../fixtures/firmware-automatic/regulator-circuit"
import datasheet from "../../fixtures/firmware-automatic/tps63001-datasheet.json"

test("missing required physical pins cannot silently bypass automatic requirements", async () => {
  const server = Bun.serve({ port: 0, fetch: () => Response.json(datasheet) })
  try {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { TSCIRCUIT_DATASHEET_API_BASE_URL: server.url.toString() },
    })
    const entry = join(tmpDir, "regulator.circuit.json")
    await writeFile(
      entry,
      JSON.stringify(
        [...regulatorCircuit(), ...outputCapacitor()].filter(
          (element) =>
            element.type !== "source_port" || element.pin_number !== 5,
        ),
      ),
    )
    const result = await runCommand(`tsci check netlist ${entry}`)
    expect(result.exitCode).toBe(1)
    expect(result.stdout + result.stderr).toContain(
      "required datasheet pins are missing or ambiguous: VIN (pin 5)",
    )
    expect(result.stdout + result.stderr).toContain(
      "Add or correct these physical pin mappings",
    )
  } finally {
    server.stop(true)
  }
}, 30000)
