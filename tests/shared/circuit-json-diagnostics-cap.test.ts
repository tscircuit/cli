import { expect, test } from "bun:test"
import {
  formatCircuitJsonDiagnostics,
  type CircuitJsonIssue,
} from "lib/shared/circuit-json-diagnostics"

const repeatedErrors: CircuitJsonIssue[] = Array.from(
  { length: 25 },
  (_, index) => ({
    error_type: "pcb_footprint_overlap_error",
    message: `R${index + 1} overlaps R${index + 2}`,
  }),
)

test("prints at most 10 diagnostics of one type, then a count of the rest", () => {
  const output = formatCircuitJsonDiagnostics({
    errors: repeatedErrors,
    warnings: [],
  })
  const printedLines = output
    .split("\n")
    .filter((line) => line.startsWith("- pcb_footprint_overlap_error"))

  expect(output.split("\n")[0]).toBe("Errors: 25")
  expect(printedLines).toHaveLength(10)
  expect(output).toContain(
    "… 15 more pcb_footprint_overlap_error not shown",
  )
  expect(output).toContain("  25  pcb_footprint_overlap_error")
})

test("leaves short diagnostic lists unchanged", () => {
  const output = formatCircuitJsonDiagnostics({
    errors: [
      { error_type: "pcb_trace_error", message: "trace crosses a pad" },
      { error_type: "pcb_trace_error", message: "trace is too thin" },
    ],
    warnings: [{ warning_type: "pcb_pad_warning", message: "pad is small" }],
  })

  expect(output).toBe(
    [
      "Errors: 2",
      "Warnings: 1",
      "- pcb_trace_error: trace crosses a pad",
      "- pcb_trace_error: trace is too thin",
      "- pcb_pad_warning: pad is small",
    ].join("\n"),
  )
})
