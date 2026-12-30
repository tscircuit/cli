import { expect, test } from "bun:test"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import JSZip from "jszip"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("Gerber export writes a pill hole slot as a single-line G85 in the NPTH drill file", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuitPath = path.join(tmpDir, "slot.circuit.tsx")
  const outputPath = path.join(tmpDir, "slot-gerbers.zip")

  await writeFile(
    circuitPath,
    `export default () => (
      <board width="20mm" height="20mm" routingDisabled>
        <hole shape="pill" width="6mm" height="1.5mm" />
      </board>
    )`,
  )

  const { exitCode, stderr } = await runCommand(
    `tsci export ${circuitPath} --format gerbers --output ${outputPath}`,
  )
  expect(exitCode).toBe(0)
  expect(stderr).toBe("")

  const zip = await JSZip.loadAsync(await readFile(outputPath))
  const npthDrill = await zip.file("drill_npth.drl")!.async("string")

  // Slots must be emitted as a single G85 line; older converter versions split
  // the start point and the G85 routed span across two lines.
  expect(npthDrill).toContain("X-2.2500Y0.0000G85X2.2500Y0.0000")
  expect(npthDrill).not.toMatch(/^G85X/m)
}, 30_000)
