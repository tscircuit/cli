import { expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

// R1 extends past the right board edge.
const circuitCode = `
export default () => (
  <board width="10mm" height="10mm">
    <resistor resistance="1k" footprint="0402" name="R1" pcbX={5.2} />
  </board>
)
`

test("repro: check placement reuses a build made with pcbDisabled in the project platformConfig", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  fs.writeFileSync(
    path.join(tmpDir, "tscircuit.config.ts"),
    "export default { platformConfig: { pcbDisabled: true } }\n",
  )
  fs.writeFileSync(path.join(tmpDir, "board.circuit.tsx"), circuitCode)

  const build = await runCommand("tsci build board.circuit.tsx")
  expect(build.exitCode).toBe(0)

  const check = await runCommand("tsci check placement board.circuit.tsx")

  // Capture the bug as an expected result so this repro can merge green.
  // check placement generates the PCB itself, so it should report R1 outside
  // the board; the stacked fix changes this expectation.
  expect(check.stdout).not.toContain("pcb_component_outside_board_error")
}, 30_000)
