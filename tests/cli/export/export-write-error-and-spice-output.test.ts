import { expect, test } from "bun:test"
import { copyFile, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { getSpiceCsvOutputPath } from "cli/export/register"
import { exportSnippet } from "lib/shared/export-snippet"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("getSpiceCsvOutputPath derives a distinct CSV path for every SPICE output naming pattern", () => {
  expect(getSpiceCsvOutputPath("/tmp/rc.spice.cir")).toBe("/tmp/rc.csv")
  expect(getSpiceCsvOutputPath("/tmp/rc.SPICE.CIR")).toBe("/tmp/rc.csv")
  expect(getSpiceCsvOutputPath("/tmp/custom.cir")).toBe("/tmp/custom.csv")
  expect(getSpiceCsvOutputPath("/tmp/custom.spice")).toBe("/tmp/custom.csv")
  expect(getSpiceCsvOutputPath("/tmp/custom")).toBe("/tmp/custom.csv")
  expect(getSpiceCsvOutputPath("/tmp/results.csv")).toBe("/tmp/results.sim.csv")
})

const circuitJsonFixturePath = path.resolve(
  import.meta.dir,
  "../../fixtures/export/output-path-board.circuit.json",
)

test("exportSnippet does not invoke onSuccess or onExit(0) when writing the output file fails", async () => {
  const { tmpDir } = await getCliTestFixture()
  const circuitPath = path.join(tmpDir, "board.circuit.json")
  await copyFile(circuitJsonFixturePath, circuitPath)

  const missingDirOutput = path.join(tmpDir, "does-not-exist", "board.pcb.svg")
  const errors: string[] = []
  const exitCodes: number[] = []
  let successCalls = 0

  await exportSnippet({
    filePath: circuitPath,
    format: "pcb-svg",
    outputPath: missingDirOutput,
    onError: (message) => errors.push(message),
    onExit: (code) => exitCodes.push(code),
    onSuccess: () => {
      successCalls++
    },
  })

  expect(errors.length).toBeGreaterThan(0)
  expect(exitCodes).toEqual([1])
  expect(successCalls).toBe(0)
})

const simpleSpiceCircuit = `export default () => (
  <board width={20} height={20}>
    <voltagesource name="V1" voltage="5V" />
    <resistor name="R1" resistance="1k" footprint="0603" />
    <trace from=".V1 > .pin1" to=".R1 > .pin1" />
    <trace from=".R1 > .pin2" to=".V1 > .pin2" />
    <trace from=".V1 > .pin2" to="net.GND" />
  </board>
)`

test(
  "tsci export -f spice with a custom --output path preserves the SPICE netlist and writes CSV separately",
  async () => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    const circuitPath = path.join(tmpDir, "rc.tsx")
    const customSpicePath = path.join(tmpDir, "custom-netlist.cir")
    const expectedCsvPath = path.join(tmpDir, "custom-netlist.csv")

    await writeFile(circuitPath, simpleSpiceCircuit)

    const { stdout, exitCode } = await runCommand(
      `tsci export ${circuitPath} -f spice -o ${customSpicePath}`,
    )

    expect(exitCode).toBe(0)
    expect(stdout).toContain(
      `Exported to ${customSpicePath} and ${expectedCsvPath} (simulation results)!`,
    )

    const spiceContent = await readFile(customSpicePath, "utf-8")
    expect(spiceContent).toContain("* Circuit JSON to SPICE Netlist")
    expect(spiceContent).toContain(".END")

    const csvContent = await readFile(expectedCsvPath, "utf-8")
    expect(csvContent).toContain("time,")
  },
  { timeout: 30000 },
)
