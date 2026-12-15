import { expect, test } from "bun:test"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const board = `export default () => (
  <board width={16} height={10} routeRemaining={false}>
    <testpoint name="TP1" pcbX={-5} />
    <testpoint name="TP2" pcbX={5} />
    <testpoint name="TP3" pcbY={3} />
    <testpoint name="TP4" pcbY={-3} />
    <trace name="CLK" from="TP1.pin1" to="TP2.pin1" />
    <trace from="TP3.pin1" to="net.GND" />
    <trace from="TP4.pin1" to="net.GND" />
  </board>
)`

test("build reports a separate disconnected net alongside a missing trace", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await writeFile(path.join(tmpDir, "board.circuit.tsx"), board)

  const command = "tsci build board.circuit.tsx --disable-parts-engine"
  const { exitCode, stderr } = await runCommand(command)
  expect(exitCode).toBe(1)
  expect(
    stderr.split("\n").filter((line) => line.startsWith("Routing hint:")),
  ).toMatchInlineSnapshot(`
    [
      "Routing hint: Check routeRemaining or set pcbPath on the missing <trace /> to route it by hand.",
      "Routing hint: Check that the copper reaches each listed port on the correct layer.",
    ]
  `)

  const errors = await readFile(
    path.join(tmpDir, "dist/board/errors.json"),
    "utf8",
  )
  expect(errors).toContain("pcb_trace_missing_error")
  expect(errors).not.toContain("Routing hint:")

  const ignored = await runCommand(`${command} --ignore-routing-drc`)
  expect(ignored.exitCode).toBe(0)
  expect(ignored.stderr).not.toContain("Routing hint:")
}, 30_000)
