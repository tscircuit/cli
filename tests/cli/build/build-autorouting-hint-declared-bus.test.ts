import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const board = `
export default () => (
  <board width={24} height={14} layers={1}>
    <chip name="U1" footprint="soic8" pcbX={-7} pinLabels={{ pin5: "D0", pin6: "D1", pin7: "D2", pin8: "D3" }} />
    <chip name="U2" footprint="soic8" pcbX={7} pinLabels={{ pin4: "D0", pin3: "D1", pin2: "D2", pin1: "D3" }} />
    <trace name="DATA0" from="U1.D0" to="U2.D0" />
    <trace name="DATA1" from="U1.D1" to="U2.D1" />
    <bus name="DATA" connections={["DATA0", "DATA1"]} />
    <keepout shape="rect" width={1} height={14} pcbX={0} pcbY={0} />
  </board>
)`

test("a declared bus that fails to route gets a Bus Lanes hint with its name", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await writeFile(path.join(tmpDir, "board.circuit.tsx"), board)

  const { exitCode, stderr } = await runCommand(
    "tsci build board.circuit.tsx --disable-parts-engine",
  )
  expect(exitCode).toBe(1)
  expect(stderr).toContain(
    'Routing hint: Bus DATA has routing errors. Route it first with <autoroutingphase autorouter="bus_lanes" />: https://docs.tscircuit.com/guides/tscircuit-essentials/routing-buses',
  )
}, 30_000)
