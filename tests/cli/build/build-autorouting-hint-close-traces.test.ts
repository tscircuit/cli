import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const board = `
const wire = (x, y) => ({ route_type: "wire", x, y, width: 0.15, layer: "top" })
export default () => (
  <board width={24} height={14}>
    <pinheader name="J1" pinCount={4} pcbX={-8} pcbRotation={90} />
    <pinheader name="J2" pinCount={4} pcbX={8} pcbRotation={90} />
    <trace from="J1.pin1" to="J2.pin1" routingPhaseIndex={0} />
    <trace from="J1.pin2" to="J2.pin2" routingPhaseIndex={0} />
    <trace from="J1.pin3" to="J2.pin3" routingPhaseIndex={0} />
    <trace from="J1.pin4" to="J2.pin4" routingPhaseIndex={0} />
    <autoroutingphase
      phaseIndex={0}
      pcbTracePaths={[
        { connection: "J1.pin1", route: [wire(-8, -3.81), wire(-4, -0.3), wire(4, -0.3), wire(8, -3.81)] },
        { connection: "J1.pin2", route: [wire(-8, -1.27), wire(-4, -0.1), wire(4, -0.1), wire(8, -1.27)] },
        { connection: "J1.pin3", route: [wire(-8, 1.27), wire(-4, 0.1), wire(4, 0.1), wire(8, 1.27)] },
        { connection: "J1.pin4", route: [wire(-8, 3.81), wire(-4, 0.3), wire(4, 0.3), wire(8, 3.81)] },
      ]}
    />
  </board>
)`

test("traces routed too close together get a Bus Lanes hint", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await writeFile(path.join(tmpDir, "board.circuit.tsx"), board)

  const { exitCode, stderr } = await runCommand(
    "tsci build board.circuit.tsx --disable-parts-engine",
  )
  expect(exitCode).toBe(1)
  expect(stderr).toContain("pcb_trace_error")
  expect(stderr).toContain(
    'Routing hint: 4 connections between J1 and J2 have routing errors. If they form a bus, route them first with <autoroutingphase autorouter="bus_lanes" />: https://docs.tscircuit.com/guides/tscircuit-essentials/routing-buses',
  )
}, 30_000)
