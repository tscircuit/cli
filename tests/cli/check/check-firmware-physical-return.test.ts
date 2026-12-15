import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import {
  regulatorCircuit,
  outputCapacitor,
} from "../../fixtures/firmware-automatic/regulator-circuit"
import datasheet from "../../fixtures/firmware-automatic/tps63020-datasheet.json"

test("automatic regulator checks preserve the physical PGND return through supplier numbering and project aliases", async () => {
  const server = Bun.serve({ port: 0, fetch: () => Response.json(datasheet) })
  try {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { TSCIRCUIT_DATASHEET_API_BASE_URL: server.url.toString() },
    })
    const circuit = regulatorCircuit()
    for (const element of circuit) {
      if (
        element.type === "source_component" &&
        element.ftype === "simple_chip"
      )
        element.manufacturer_part_number = "TPS63020DSJR"
      if (
        element.type === "source_component" &&
        element.ftype === "simple_capacitor"
      )
        element.capacitance = 10e-6
      if (element.type === "source_port" && element.source_port_id === "out") {
        element.pin_number = 4
        element.name = "OUTPUT"
      }
      if (element.type === "source_port" && element.source_port_id === "vin") {
        element.pin_number = 10
        element.name = "INPUT"
      }
      if (element.type === "source_port" && element.source_port_id === "gnd") {
        element.pin_number = 15
        element.name = "THERMAL"
        element.port_hints = ["EP"]
      }
    }
    const entry = join(tmpDir, "regulator.circuit.json")
    await writeFile(entry, JSON.stringify(circuit))
    const missing = await runCommand(`tsci check netlist ${entry}`)
    expect(missing.exitCode).toBe(0)
    expect(missing.stdout).toContain("U1.OUTPUT requires a populated capacitor")
    const capacitors = outputCapacitor()
    for (const element of capacitors)
      if (
        element.type === "source_component" &&
        element.ftype === "simple_capacitor"
      )
        element.capacitance = 66e-6
    circuit.push(...capacitors)
    await writeFile(entry, JSON.stringify(circuit))
    expect((await runCommand(`tsci check netlist ${entry}`)).exitCode).toBe(0)
    for (const element of circuit) {
      if (element.type === "source_port" && element.source_port_id === "gnd") {
        element.name = "PGND"
        element.port_hints = []
      }
    }
    await writeFile(entry, JSON.stringify(circuit))
    const ambiguous = await runCommand(`tsci check netlist ${entry}`)
    expect(ambiguous.exitCode).toBe(0)
    expect(ambiguous.stdout).toContain("PGND (pinEP)")
    expect(ambiguous.stdout).not.toContain("pin undefined")
  } finally {
    server.stop(true)
  }
}, 30000)
