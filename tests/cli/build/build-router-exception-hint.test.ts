import { expect, test } from "bun:test"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const board = `
const algorithmFn = async () => { throw new TypeError("Invalid router input") }
export default () => (
  <board width={14} height={10} autorouter={{ local: true, algorithmFn }}>
    <testpoint name="TP1" pcbX={-5} pcbY={2} />
    <testpoint name="TP2" pcbX={5} pcbY={2} />
    <testpoint name="TP3" pcbX={-5} pcbY={-2} />
    <testpoint name="TP4" pcbX={5} pcbY={-2} />
    <trace name="CLK" from="TP1.pin1" to="TP2.pin1" />
    <trace name="DATA" from="TP3.pin1" to="TP4.pin1" />
  </board>
)`

test("a router exception suggests capturing the failure until the dump is enabled", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await writeFile(path.join(tmpDir, "board.circuit.tsx"), board)

  const command = "tsci build board.circuit.tsx --disable-parts-engine"
  const failed = await runCommand(command)
  expect(failed.exitCode).toBe(1)
  expect(failed.stderr).toContain("--autorouter-dump-srj failed")
  expect(failed.stderr).not.toContain("<autoroutingphase")

  const dumped = await runCommand(`${command} --autorouter-dump-srj failed`)
  expect(dumped.exitCode).toBe(1)
  expect(dumped.stderr).not.toContain("Routing hint:")
  const error = await readFile(
    path.join(tmpDir, "dist/autorouter-debug/phase-0.error.json"),
    "utf8",
  )
  expect(JSON.parse(error).error.message).toBe("Invalid router input")
}, 30_000)
