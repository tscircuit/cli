import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import {
  regulatorCircuit,
  outputCapacitor,
} from "../../fixtures/firmware-automatic/regulator-circuit"
import datasheet from "../../fixtures/firmware-automatic/tps63001-datasheet.json"

test("ordinary checks fetch component requirements and warn about missing capacitors without manual TSX flags", async () => {
  const server = Bun.serve({ port: 0, fetch: () => Response.json(datasheet) })
  try {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { TSCIRCUIT_DATASHEET_API_BASE_URL: server.url.toString() },
    })
    const entry = join(tmpDir, "regulator.circuit.json")
    await writeFile(entry, JSON.stringify(regulatorCircuit()))
    for (const command of [
      "check",
      "check netlist",
      "check firmware",
      "build",
    ]) {
      const broken = await runCommand(`tsci ${command} ${entry}`)
      expect(broken.exitCode).toBe(0)
      if (command !== "build") {
        expect(broken.stdout).toContain("source_firmware_compatibility_warning")
        expect(broken.stdout).toContain("Errors: 0")
      }
      expect(broken.stdout + broken.stderr).toContain(
        "U1.VOUT requires a populated capacitor",
      )
    }
    await writeFile(
      entry,
      JSON.stringify([...regulatorCircuit(), ...outputCapacitor()]),
    )
    expect((await runCommand(`tsci check ${entry}`)).exitCode).toBe(0)
    expect((await runCommand(`tsci build ${entry}`)).exitCode).toBe(0)
  } finally {
    server.stop(true)
  }
}, 30000)
