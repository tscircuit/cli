import { expect, test } from "bun:test"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("check --all restores the complete list of diagnostic messages", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const file = join(tmpDir, "diagnostics.circuit.json")
  await Bun.write(
    file,
    JSON.stringify(
      Array.from({ length: 12 }, (_, index) => ({
        type: "pcb_footprint_overlap_error",
        message: `overlap ${index}`,
      })),
    ),
  )

  const capped = await runCommand(`tsci check ${file}`)
  expect(capped.stdout).toContain("Errors: 12")
  expect(capped.stdout).toContain(
    "… 2 more pcb_footprint_overlap_error not shown",
  )
  expect(capped.stdout).not.toContain("overlap 10")

  const all = await runCommand(`tsci check --all ${file}`)
  expect(all.stdout).toContain("overlap 11")
  expect(all.stdout).not.toContain("not shown")
  expect(all.exitCode).toBe(capped.exitCode)
})
