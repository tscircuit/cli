import { expect, test } from "bun:test"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const circuitCode = `
export default () => (
  <board width="10mm" height="10mm">
    <resistor
      resistance="1k"
      footprint="0402"
      name="R1"
      schX={3}
      pcbX={3}
    />
    <capacitor
      capacitance="1000pF"
      footprint="0402"
      name="C1"
      schX={-3}
      pcbX={-3}
    />
    <trace from=".R1 > .pin1" to=".C1 > .pin1" />
  </board>
)`

test("export readable-netlist", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuitPath = path.join(tmpDir, "test-circuit.tsx")

  await writeFile(circuitPath, circuitCode)

  const { stdout, stderr } = await runCommand(
    `tsci export ${circuitPath} -f readable-netlist`,
  )
  // TODO: Remove this when the autorouter is not emitting this warning
  expect(stderr).toBe("")

  const readableNetlist = await readFile(
    path.join(tmpDir, "test-circuit-readable.netlist"),
    "utf-8",
  )
  expect(readableNetlist).toMatchInlineSnapshot(`
    "COMPONENTS:
     - R1: 1kΩ res0402 resistor
     - C1: 1000pF cap0402_nonpolarized capacitor

    NET: C1_pos
      - R1 pin1
      - C1 pin1 (+)


    EMPTY NET PINS:
      - R1 pin2
      - C1 pin2 (-)

    COMPONENT_PINS:
    R1 (1kΩ res0402)
    - pin1(anode, pos, left): NETS(C1_pos)
    - pin2(cathode, neg, right): NETS(R1_neg)

    C1 (1000pF cap0402_nonpolarized)
    - pin1(pos, anode, left): NETS(C1_pos)
    - pin2(neg, cathode, right): NETS(C1_neg)
    "
  `)
})
