import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const circuitJson = [
  {
    type: "source_pin_missing_trace_warning",
    warning_type: "source_pin_missing_trace_warning",
    message: "Port pin2 on C1 is missing a trace",
  },
  {
    type: "schematic_component_styling_warning",
    warning_type: "schematic_component_styling_warning",
    message: "R1 overlaps C1. Separate their schematic bodies.",
  },
  {
    type: "pcb_trace_too_long_warning",
    warning_type: "pcb_trace_too_long_warning",
    message: "Trace [.R1 > .pin1 to .U1 > .pin1] is longer than 20mm",
  },
  ...Array.from({ length: 12 }, (_, i) => ({
    type: "supplier_footprint_mismatch_warning",
    warning_type: "supplier_footprint_mismatch_warning",
    message: `R${i + 1} footprint "0402" does not match the supplier footprint`,
  })),
  {
    type: "schematic_missing_sheet_warning",
    warning_type: "schematic_missing_sheet_warning",
    message: "No <schematicsheet> was found.",
  },
  {
    type: "schematic_component_styling_warning",
    warning_type: "schematic_component_styling_warning",
    message: "R2 overlaps C2. Separate their schematic bodies.",
  },
  {
    type: "cad_explosion_collision_check_warning",
    warning_type: "cad_explosion_collision_check_warning",
    message: "The explosion collision check was skipped",
  },
]

const getWarningOutput = (stdout: string) =>
  stdout
    .slice(
      stdout.indexOf("Circuit JSON written"),
      stdout.indexOf("Build complete"),
    )
    .trim()

test("repro: build ends its warnings with no summary by area and no check command", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()

  await writeFile(
    path.join(tmpDir, "board.circuit.json"),
    JSON.stringify(circuitJson),
  )
  await writeFile(path.join(tmpDir, "package.json"), "{}")

  const { exitCode, stdout, stderr } = await runCommand(
    "tsci build board.circuit.json",
  )

  expect(exitCode).toBe(0)
  expect(stderr).toBe("")
  // Capture the current output as the expected result so this repro can merge green.
  expect(getWarningOutput(stdout)).toMatchInlineSnapshot(`
    "Circuit JSON written to dist/board/circuit.json
    Port pin2 on C1 is missing a trace
    R1 overlaps C1. Separate their schematic bodies.
    Trace [.R1 > .pin1 to .U1 > .pin1] is longer than 20mm
    R1 footprint "0402" does not match the supplier footprint
    R2 footprint "0402" does not match the supplier footprint
    R3 footprint "0402" does not match the supplier footprint
    R4 footprint "0402" does not match the supplier footprint
    R5 footprint "0402" does not match the supplier footprint
    R6 footprint "0402" does not match the supplier footprint
    R7 footprint "0402" does not match the supplier footprint
    R8 footprint "0402" does not match the supplier footprint
    R9 footprint "0402" does not match the supplier footprint
    R10 footprint "0402" does not match the supplier footprint
    No <schematicsheet> was found.
    R2 overlaps C2. Separate their schematic bodies.
    The explosion collision check was skipped
    … 2 more supplier_footprint_mismatch_warning not shown"
  `)
}, 30_000)
