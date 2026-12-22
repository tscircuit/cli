import { expect, test } from "bun:test"
import path from "node:path"
import { writeFile } from "node:fs/promises"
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
)
`

const placementDrcCircuitCode = `
export default () => (
  <board width="10mm" height="10mm">
    <resistor resistance="1k" footprint="0402" name="R1" pcbX={5.2} pcbY={0} />
    <capacitor capacitance="1000pF" footprint="0402" name="C1" pcbX={0} pcbY={0} />
    <trace from=".R1 > .pin1" to=".C1 > .pin1" />
  </board>
)
`

test("check netlist includes readable netlist output", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuitPath = path.join(tmpDir, "test-circuit.tsx")

  await writeFile(circuitPath, circuitCode)

  const { stdout, stderr, exitCode } = await runCommand(
    `tsci check netlist ${circuitPath}`,
  )

  expect(exitCode).toBe(0)
  expect(stderr).toBe("")
  expect(stdout).toContain("Errors: 0")
  expect(stdout).toMatch(/Warnings: \d+/)
  expect(stdout).toContain("Readable Netlist:")
  expect(stdout).toContain("COMPONENTS:")
  expect(stdout).toContain("R1")
  expect(stdout).toContain("C1")
  expect(stdout).toContain("NET: C1_pos")
}, 20_000)

test("check netlist filters out placement diagnostics", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuitPath = path.join(tmpDir, "placement-drc-circuit.tsx")

  await writeFile(circuitPath, placementDrcCircuitCode)

  const { stdout, stderr, exitCode } = await runCommand(
    `tsci check netlist ${circuitPath}`,
  )

  expect(exitCode).toBe(0)
  expect(stderr).toBe("")
  expect(stdout).toContain("Errors: 0")
  expect(stdout).toContain("Warnings: 0")
  expect(stdout).toContain("Readable Netlist:")
  expect(stdout).not.toContain("placement")
  expect(stdout).not.toContain("pcb_component_outside_board_error")
  expect(stdout).not.toContain("Component R1 extends outside board boundaries")
}, 20_000)

test("possible inrush without net props counts once and fails strict mode", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const file = path.join(tmpDir, "circuit.json")
  await writeFile(
    file,
    JSON.stringify([
      {
        type: "source_power_inrush_warning",
        warning_type: "source_power_inrush_warning",
        source_power_inrush_warning_id: "source_power_inrush_warning_sw",
        paths: [
          { capacitor_source_component_ids: ["cap"], capacitance: 613.1e-6 },
        ],
        message:
          "VMOTOR has 613.1 µF behind U11. High inrush current may occur at switch-on. Set nominalVoltage and maxChargingCurrent on PD_LOAD.",
      },
    ]),
  )
  const { stdout, exitCode } = await runCommand(
    `tsci check netlist ${file} --strict-inrush`,
  )
  expect(exitCode).toBe(1)
  expect(stdout).toContain("Errors: 0\nWarnings: 1")
  expect(stdout).toContain("source_power_inrush_warning: VMOTOR")
  expect(stdout).not.toContain("Hints:")
  expect(stdout).toContain("nominalVoltage and maxChargingCurrent")
  expect(stdout.match(/VMOTOR/g)).toHaveLength(1)
}, 20000)

test("inrush warnings only fail the explicit strict check", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const file = path.join(tmpDir, "switch.circuit.json")
  await writeFile(
    file,
    JSON.stringify([
      {
        type: "source_power_inrush_warning",
        warning_type: "source_power_inrush_warning",
        message: "Over the charging current limit",
      },
    ]),
  )
  const cmd = `tsci check netlist ${file}`
  const normal = await runCommand(cmd)
  expect(normal.exitCode).toBe(0)
  expect(normal.stdout).toContain("Warnings: 1")
  expect(normal.stdout).not.toContain("Hints:")
  const strict = await runCommand(cmd + " --strict-inrush")
  expect(strict.stdout).toContain("Over the charging current limit")
  expect(strict.exitCode).toBe(1)
}, 30000)

test("an existing TSX build can be screened like an older standalone export", async () => {
  const { tmpDir } = await getCliTestFixture()
  const { loadCheckInput } = await import("cli/check/shared")
  const {
    getCircuitJsonBuildOutputPath,
    getSourceFilesystemMd5Hash,
    addSourceFilesystemHashToCircuitJson,
  } = await import("lib/shared/circuit-json-build-cache")
  const filePath = path.join(tmpDir, "board.circuit.tsx")
  await writeFile(filePath, circuitCode)
  const saved = addSourceFilesystemHashToCircuitJson(
    [],
    getSourceFilesystemMd5Hash(filePath),
  )
  const file = getCircuitJsonBuildOutputPath(filePath)
  await Bun.write(file, JSON.stringify(saved))
  const input = await loadCheckInput({
    filePath,
    platformConfig: { pcbDisabled: true },
  })
  expect(input.isPrebuilt).toBe(true)
  expect(input.circuitJson).toEqual(saved)
})
