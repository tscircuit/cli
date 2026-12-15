import { expect, test } from "bun:test"
import type { CircuitJson, SourceSimpleCapacitor } from "circuit-json"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import datasheet from "../../fixtures/firmware-automatic/rp2040-core-datasheet.json"

test("the real motor controller requires a populated and connected capacitor on its core rail", async () => {
  const publishedCircuit: CircuitJson = JSON.parse(
    new TextDecoder().decode(
      Bun.gunzipSync(
        new Uint8Array(
          await Bun.file(
            new URL(
              "../../fixtures/explosion/assembled.circuit.json.gz",
              import.meta.url,
            ),
          ).arrayBuffer(),
        ),
      ),
    ),
  )
  const sourceCircuit = publishedCircuit.filter((element) =>
    element.type.startsWith("source_"),
  )
  const coreCapacitors = sourceCircuit.filter(
    (component): component is SourceSimpleCapacitor =>
      component.type === "source_component" &&
      component.ftype === "simple_capacitor" &&
      ["C_CORE", "C_DVDD1", "C_DVDD2"].includes(component.name),
  )
  expect(coreCapacitors).toHaveLength(3)
  for (const capacitor of coreCapacitors) capacitor.do_not_place = true
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      const url = new URL(request.url)
      return url.pathname === "/datasheets/get" &&
        url.searchParams.get("chip_name") === "rp2040"
        ? Response.json(datasheet)
        : new Response(null, { status: 404 })
    },
  })
  try {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { TSCIRCUIT_DATASHEET_API_BASE_URL: server.url.toString() },
    })
    const entry = join(tmpDir, "motor-controller.circuit.json")
    await Bun.write(entry, JSON.stringify(sourceCircuit))
    const omitted = await runCommand(`tsci check netlist ${entry}`)
    expect(omitted.exitCode).toBe(0)
    expect(omitted.stdout).toContain(
      "U1.DVDD2 should have a populated decoupling capacitor",
    )
    const remainingCapacitor = coreCapacitors.find(
      (capacitor) => capacitor.name === "C_DVDD2",
    )
    if (!remainingCapacitor)
      throw new Error("Motor controller C_DVDD2 is missing")
    remainingCapacitor.do_not_place = false
    await Bun.write(entry, JSON.stringify(sourceCircuit))
    const populated = await runCommand(`tsci check netlist ${entry}`)
    expect(populated.exitCode).toBe(0)
    expect(populated.stdout).not.toContain(
      "source_firmware_compatibility_warning",
    )
    const returnPort = sourceCircuit.find(
      (port) =>
        port.type === "source_port" &&
        port.source_component_id === remainingCapacitor.source_component_id &&
        port.pin_number === 2,
    )
    if (returnPort?.type !== "source_port")
      throw new Error("C_DVDD2 return pin is missing")
    const returnTrace = sourceCircuit.find(
      (trace) =>
        trace.type === "source_trace" &&
        trace.connected_source_port_ids.includes(returnPort.source_port_id),
    )
    if (!returnTrace) throw new Error("C_DVDD2 return trace is missing")
    const disconnected = sourceCircuit.filter((trace) => trace !== returnTrace)
    await Bun.write(entry, JSON.stringify(disconnected))
    const openReturn = await runCommand(`tsci check netlist ${entry}`)
    expect(openReturn.exitCode).toBe(0)
    expect(openReturn.stdout).toContain(
      "U1.DVDD2 should have a populated decoupling capacitor",
    )
    disconnected.push(returnTrace)
    await Bun.write(entry, JSON.stringify(disconnected))
    const reconnected = await runCommand(`tsci check netlist ${entry}`)
    expect(reconnected.exitCode).toBe(0)
    expect(reconnected.stdout).not.toContain(
      "source_firmware_compatibility_warning",
    )
  } finally {
    server.stop(true)
  }
}, 30000)
