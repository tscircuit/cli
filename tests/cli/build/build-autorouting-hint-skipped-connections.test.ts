import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const board = `
const pins = Array.from({ length: 51 }, (_, i) => i + 1)
export default () => (
  <board width={140} height={30}>
    <pinheader name="J1" pinCount={51} pcbY={8} />
    <pinheader name="J2" pinCount={51} pcbY={-8} />
    {pins.map((pin) => (
      <trace key={pin} name={"D" + pin} from={"J1.pin" + pin} to={"J2.pin" + pin} />
    ))}
  </board>
)`

const boardWithBusLanes = `
const pins = Array.from({ length: 51 }, (_, i) => i + 1)
export default () => (
  <board width={140} height={30}>
    <pinheader name="J1" pinCount={51} pcbY={8} />
    <pinheader name="J2" pinCount={51} pcbY={-8} />
    {pins.map((pin) => (
      <trace key={pin} name={"D" + pin} from={"J1.pin" + pin} to={"J2.pin" + pin} />
    ))}
    <autoroutingphase phaseIndex={0} autorouter="bus_lanes" />
    <bus name="DATA" routingPhaseIndex={0} connections={pins.map((pin) => "D" + pin)} />
  </board>
)`

test("following the hint for a bus over the 50 connection limit fixes the build", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await writeFile(path.join(tmpDir, "board.circuit.tsx"), board)

  const { exitCode, stderr } = await runCommand(
    "tsci build board.circuit.tsx --disable-parts-engine",
  )
  expect(exitCode).toBe(1)
  expect(stderr).toContain("Remaining routes left unrouted")
  expect(stderr).toContain(
    'Routing hint: 51 connections between J1 and J2 have routing errors. If they form a bus, route them first with <autoroutingphase autorouter="bus_lanes" />: https://docs.tscircuit.com/guides/tscircuit-essentials/routing-buses',
  )

  await writeFile(path.join(tmpDir, "board.circuit.tsx"), boardWithBusLanes)
  const buildWithBusLanes = await runCommand(
    "tsci build board.circuit.tsx --disable-parts-engine",
  )
  expect(buildWithBusLanes.stderr).not.toContain("Routing hint:")
  expect(buildWithBusLanes.exitCode).toBe(0)
}, 60_000)
