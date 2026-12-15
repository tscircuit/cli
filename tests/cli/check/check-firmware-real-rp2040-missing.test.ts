import { expect, test } from "bun:test"
import type {
  CircuitJson,
  SourceSimpleCapacitor,
  SourcePort,
} from "circuit-json"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import datasheet from "../../fixtures/firmware-automatic/rp2040-core-datasheet.json"

test("the real motor controller loads RP2040 facts and warns when core capacitors are removed", async () => {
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
  // Preserve the complete real board's source netlist; layout/model records are unnecessary here.
  const sourceCircuit = publishedCircuit.filter((element) =>
    element.type.startsWith("source_"),
  )
  const corePin = sourceCircuit.find(
    (port) => port.type === "source_port" && port.name === "DVDD2",
  )
  expect(corePin).toMatchObject({ type: "source_port", pin_number: 23 })
  expect(corePin).not.toHaveProperty("should_have_decoupling_capacitor")
  const coreCapacitors = sourceCircuit.filter(
    (component): component is SourceSimpleCapacitor =>
      component.type === "source_component" &&
      component.ftype === "simple_capacitor" &&
      ["C_CORE", "C_DVDD1", "C_DVDD2"].includes(component.name),
  )
  expect(coreCapacitors.map((component) => component.name).sort()).toEqual([
    "C_CORE",
    "C_DVDD1",
    "C_DVDD2",
  ])
  const capacitorIds = new Set(
    coreCapacitors.map((component) => component.source_component_id),
  )
  const capacitorPortIds = new Set(
    sourceCircuit
      .filter(
        (port): port is SourcePort =>
          port.type === "source_port" &&
          capacitorIds.has(port.source_component_id!),
      )
      .map((port) => port.source_port_id),
  )
  const missingCapacitors = sourceCircuit.filter((element) => {
    if (element.type === "source_component")
      return !capacitorIds.has(element.source_component_id)
    if (element.type === "source_port")
      return !capacitorIds.has(element.source_component_id!)
    if (element.type === "source_trace")
      return !element.connected_source_port_ids.some((port) =>
        capacitorPortIds.has(port),
      )
    return true
  })
  let metadataReads = 0
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      const url = new URL(request.url)
      if (
        url.pathname !== "/datasheets/get" ||
        url.searchParams.get("chip_name") !== "rp2040"
      )
        return new Response(null, { status: 404 })
      metadataReads++
      return Response.json(datasheet)
    },
  })
  try {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { TSCIRCUIT_DATASHEET_API_BASE_URL: server.url.toString() },
    })
    const entry = join(tmpDir, "motor-controller.circuit.json")
    await Bun.write(entry, JSON.stringify(sourceCircuit))
    const original = await runCommand(`tsci check netlist ${entry}`)
    expect(original.exitCode).toBe(0)
    expect(original.stdout).not.toContain(
      "source_firmware_compatibility_warning",
    )
    await Bun.write(entry, JSON.stringify(missingCapacitors))
    const missing = await runCommand(`tsci check netlist ${entry}`)
    expect(missing.exitCode).toBe(0)
    expect(missing.stdout).toContain(
      "U1.DVDD2 should have a populated decoupling capacitor",
    )
    await Bun.write(entry, JSON.stringify(sourceCircuit))
    const restored = await runCommand(`tsci check netlist ${entry}`)
    expect(restored.exitCode).toBe(0)
    expect(restored.stdout).not.toContain(
      "source_firmware_compatibility_warning",
    )
    expect(metadataReads).toBe(3)
  } finally {
    server.stop(true)
  }
}, 30000)
