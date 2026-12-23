import { expect, test } from "bun:test"
import { formatCircuitJsonDiagnostics } from "lib/shared/circuit-json-diagnostics"

test("check caps repeated diagnostics without losing totals or other types", () => {
  const errors = Array.from({ length: 12 }, (_, index) => ({
    type: "pcb_footprint_overlap_error",
    message: `overlap ${index}`,
  }))
  const warnings = [
    { type: "source_property_ignored_warning", message: "warning" },
  ]
  const output = formatCircuitJsonDiagnostics({ errors, warnings })

  expect(output).toContain("Errors: 12")
  expect(output).toContain("Warnings: 1")
  expect(output).toContain("overlap 9")
  expect(output).not.toContain("overlap 10")
  expect(output).toContain("… 2 more pcb_footprint_overlap_error not shown")
  expect(output).toContain("source_property_ignored_warning: warning")
  expect(output).toContain("12  pcb_footprint_overlap_error")

  const fullOutput = formatCircuitJsonDiagnostics(
    { errors, warnings },
    { all: true },
  )
  expect(fullOutput).toContain("overlap 11")
  expect(fullOutput).not.toContain("not shown")
})
