import { expect, test } from "bun:test"
import { mkdir, symlink, writeFile } from "node:fs/promises"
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

test("parallel builds print the Bus Lanes hint for each board", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await mkdir(path.join(tmpDir, "node_modules"))
  await symlink(
    path.resolve("node_modules/react"),
    path.join(tmpDir, "node_modules/react"),
    "dir",
  )
  await writeFile(path.join(tmpDir, "first.circuit.tsx"), board)
  await writeFile(path.join(tmpDir, "second.circuit.tsx"), board)

  const { exitCode, stdout } = await runCommand(
    "tsci build --concurrency 2 --disable-parts-engine",
  )
  expect(exitCode).toBe(1)
  expect(stdout.match(/Routing hint: Traces between J1 and J2/g)).toHaveLength(
    2,
  )
}, 30_000)
