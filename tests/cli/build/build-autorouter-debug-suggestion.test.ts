import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const board = `
export default () => (
  <board width={14} height={10} layers={1}>
    <testpoint name="TP1" pcbX={-5} />
    <testpoint name="TP2" pcbX={5} />
    <keepout shape="rect" width={2} height={10} pcbX={0} pcbY={0} />
    <trace from="TP1.pin1" to="TP2.pin1" />
  </board>
)`

test("a failed autorouting phase suggests --autorouter-debug", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await writeFile(path.join(tmpDir, "board.circuit.tsx"), board)

  const { exitCode, stdout } = await runCommand(
    "tsci build board.circuit.tsx --disable-parts-engine",
  )
  expect(exitCode).toBe(1)
  expect(stdout).toContain(
    "Re-run with --autorouter-debug to save images of the unrouted board and each completed phase.",
  )
}, 30_000)
