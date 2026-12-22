import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const board = `
export default () => (
  <board width={24} height={14} layers={1}>
    <chip
      name="U1"
      footprint="soic8"
      pcbX={-7}
      pinLabels={{ pin1: "GND1", pin2: "GND2", pin5: "D0", pin6: "D1", pin7: "D2", pin8: "D3" }}
      connections={{ D0: "net.D0", D1: "net.D1", D2: "net.D2", D3: "net.D3", GND1: "net.GND", GND2: "net.GND" }}
    />
    <chip
      name="U2"
      footprint="soic8"
      pcbX={7}
      pinLabels={{ pin1: "D3", pin2: "D2", pin3: "D1", pin4: "D0", pin7: "GND1", pin8: "GND2" }}
      connections={{ D0: "net.D0", D1: "net.D1", D2: "net.D2", D3: "net.D3", GND1: "net.GND", GND2: "net.GND" }}
    />
    <keepout shape="rect" width={1} height={14} pcbX={0} pcbY={0} />
  </board>
)`

test("a hint counts connections made through nets and leaves out shared ground", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await writeFile(path.join(tmpDir, "board.circuit.tsx"), board)

  const { exitCode, stderr } = await runCommand(
    "tsci build board.circuit.tsx --disable-parts-engine",
  )
  expect(exitCode).toBe(1)
  expect(stderr).toContain(
    'Routing hint: 4 connections between U1 and U2 have routing errors. If they form a bus, route them first with <autoroutingphase autorouter="bus_lanes" />: https://docs.tscircuit.com/guides/tscircuit-essentials/routing-buses',
  )
}, 30_000)
