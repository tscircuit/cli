import { expect, test } from "bun:test"
import { unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { formatCircuitJsonDiagnostics } from "lib/shared/circuit-json-diagnostics"
import {
  capFlaggedComponentIssues,
  checkPlacement,
} from "../../../cli/check/placement/register"
import { check } from "../../../cli/check/register"
import { checkSource } from "../../../cli/check/source/register"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const makeRepeatedDiagnosticsJson = () =>
  JSON.stringify([
    ...Array.from({ length: 15 }, (_, i) => ({
      type: "pcb_footprint_overlap_error",
      error_type: "pcb_footprint_overlap_error",
      message: `Footprint overlap #${i + 1}`,
    })),
    ...Array.from({ length: 14 }, (_, i) => ({
      type: "source_property_ignored_warning",
      warning_type: "source_property_ignored_warning",
      message: `Ignored property #${i + 1}`,
    })),
  ])

test("formatCircuitJsonDiagnostics caps repeated diagnostics by type and prints summary", () => {
  const errors = Array.from({ length: 13 }, (_, i) => ({
    type: "pcb_footprint_overlap_error",
    error_type: "pcb_footprint_overlap_error",
    message: `overlap ${i + 1}`,
  }))
  const warnings = Array.from({ length: 12 }, (_, i) => ({
    type: "source_property_ignored_warning",
    warning_type: "source_property_ignored_warning",
    message: `ignored ${i + 1}`,
  }))

  const capped = formatCircuitJsonDiagnostics({ errors, warnings })
  expect(capped).toContain("Errors: 13")
  expect(capped).toContain("Warnings: 12")
  expect(capped).toContain("- pcb_footprint_overlap_error: overlap 10")
  expect(capped).not.toContain("- pcb_footprint_overlap_error: overlap 11")
  expect(capped).toContain("… 3 more pcb_footprint_overlap_error not shown")
  expect(capped).toContain("- source_property_ignored_warning: ignored 10")
  expect(capped).not.toContain("- source_property_ignored_warning: ignored 11")
  expect(capped).toContain("… 2 more source_property_ignored_warning not shown")
  expect(capped).toContain(
    "Diagnostic counts by type (pass --all to show all):",
  )
  expect(capped).toContain("  13  pcb_footprint_overlap_error")
  expect(capped).toContain("  12  source_property_ignored_warning")

  const uncapped = formatCircuitJsonDiagnostics({ errors, warnings, all: true })
  expect(uncapped).toContain("- pcb_footprint_overlap_error: overlap 13")
  expect(uncapped).toContain("- source_property_ignored_warning: ignored 12")
  expect(uncapped).not.toContain("not shown")
  expect(uncapped).not.toContain("Diagnostic counts by type")
})

test("capFlaggedComponentIssues caps per-component issue lists to 5 without altering other sections", () => {
  const sampleReport = [
    "placement summary: 8 overlaps",
    "",
    "board top-layer utilization:",
    "- occupied: 10%",
    "- empty spaces over 5% of board area:",
    "  - 20%; minX=0mm",
    "  - 18%; minX=1mm",
    "  - 16%; minX=2mm",
    "  - 14%; minX=3mm",
    "  - 12%; minX=4mm",
    "  - 10%; minX=5mm",
    "",
    "flagged components:",
    "- R1",
    "  source placement: x=0, y=0",
    "  resolved placement: center=(0mm, 0mm) on top",
    "  issues:",
    ...Array.from({ length: 8 }, (_, i) => `  - R1 overlaps R${i + 2}.`),
    "- R9",
    "  source placement: x=1, y=0",
    "  resolved placement: center=(1mm, 0mm) on top",
    "  issues:",
    "  - R9 overlaps R10.",
    "  - R9 overlaps R11.",
  ].join("\n")

  const capped = capFlaggedComponentIssues(sampleReport)
  expect(capped).toContain("  - 10%; minX=5mm")
  expect(capped).toContain("  - R1 overlaps R6.")
  expect(capped).not.toContain("  - R1 overlaps R7.")
  expect(capped).toContain("  … 3 more")
  expect(capped).toContain("  - R9 overlaps R10.")
  expect(capped).toContain("  - R9 overlaps R11.")
  expect(capped.match(/… \d+ more/g)).toEqual(["… 3 more"])
})

test("check, checkSource, and checkPlacement cap diagnostics by default and show all when all=true", async () => {
  const { tmpDir: dir } = await getCliTestFixture()
  const circuitJsonPath = path.join(dir, "repeated.circuit.json")
  await writeFile(circuitJsonPath, makeRepeatedDiagnosticsJson())

  const checkCapped = await check(circuitJsonPath)
  expect(checkCapped).toContain("Footprint overlap #10")
  expect(checkCapped).not.toContain("Footprint overlap #11")
  expect(checkCapped).toContain(
    "… 5 more pcb_footprint_overlap_error not shown",
  )
  expect(checkCapped).toContain("  15  pcb_footprint_overlap_error")

  const checkUncapped = await check(circuitJsonPath, { all: true })
  expect(checkUncapped).toContain("Footprint overlap #15")
  expect(checkUncapped).not.toContain("not shown")

  const sourceCapped = await checkSource(circuitJsonPath)
  expect(sourceCapped).toContain("Ignored property #10")
  expect(sourceCapped).not.toContain("Ignored property #11")
  expect(sourceCapped).toContain(
    "… 4 more source_property_ignored_warning not shown",
  )

  const sourceUncapped = await checkSource(circuitJsonPath, { all: true })
  expect(sourceUncapped).toContain("Ignored property #14")
  expect(sourceUncapped).not.toContain("not shown")

  const boardPath = path.join(
    process.cwd(),
    `tmp-check-cap-${Date.now()}-${Math.random().toString(36).slice(2)}.tsx`,
  )
  await writeFile(
    boardPath,
    `
export default () => (
  <board width="20mm" height="20mm" routingDisabled>
    {Array.from({ length: 12 }, (_, i) => (
      <resistor key={i} name={\`R\${i + 1}\`} resistance="10k" footprint="0603" pcbX={0} pcbY={0} />
    ))}
  </board>
)
`,
  )

  try {
    const placementCapped = await checkPlacement(boardPath)
    expect(placementCapped).toContain("flagged components:")
    expect(placementCapped).toContain("  … ")
    expect(placementCapped).toContain("placement drc:")
    expect(placementCapped).toContain(
      "… 56 more pcb_footprint_overlap_error not shown",
    )
    expect(placementCapped).toContain(
      "Diagnostic counts by type (pass --all to show all):",
    )
    expect(placementCapped).toContain("  66  pcb_footprint_overlap_error")
    expect(
      placementCapped.match(/^- pcb_footprint_overlap_error:/gm)?.length ?? 0,
    ).toBe(10)

    const placementUncapped = await checkPlacement(boardPath, undefined, {
      all: true,
    })
    expect(placementUncapped).not.toContain("not shown")
    expect(placementUncapped).not.toContain("  … ")
    expect(
      placementUncapped.match(/^- pcb_footprint_overlap_error:/gm)?.length ?? 0,
    ).toBe(66)
  } finally {
    await unlink(boardPath)
  }
}, 40_000)

test("tsci check CLI caps repeated diagnostics by default", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuitJsonPath = path.join(tmpDir, "repeated.circuit.json")
  await writeFile(circuitJsonPath, makeRepeatedDiagnosticsJson())

  const { stdout, stderr } = await runCommand(`tsci check ${circuitJsonPath}`)
  expect(stderr).toBe("")
  expect(stdout).toContain("Footprint overlap #10")
  expect(stdout).not.toContain("Footprint overlap #11")
  expect(stdout).toContain("… 5 more pcb_footprint_overlap_error not shown")
  expect(stdout).toContain("  15  pcb_footprint_overlap_error")
}, 30_000)

test("tsci check --all and tsci check placement --all CLI flags disable diagnostic capping", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuitJsonPath = path.join(tmpDir, "repeated.circuit.json")
  await writeFile(circuitJsonPath, makeRepeatedDiagnosticsJson())

  const { stdout, stderr } = await runCommand(
    `tsci check placement ${circuitJsonPath} --all`,
  )
  expect(stderr).toBe("")
  expect(stdout).toContain("Footprint overlap #15")
  expect(stdout).not.toContain("not shown")
}, 30_000)
