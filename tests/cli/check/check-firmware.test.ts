import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { firmwareReferenceCircuit } from "../../fixtures/firmware-reference-circuit"

test("firmware check follows TSX requirements through Core and reports warnings without failing", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const entry = path.join(tmpDir, "reference.circuit.tsx")
  await writeFile(entry, firmwareReferenceCircuit)
  const broken = await runCommand(`tsci check firmware ${entry}`)
  expect(broken.exitCode).toBe(0)
  expect(broken.stdout).toContain("required")
  expect(broken.stdout).toContain("Errors: 0")
  expect(broken.stdout).toContain("Warnings: 1")
  expect(broken.stdout).toContain("source_firmware_compatibility_warning")
  const corrected = firmwareReferenceCircuit.replace(
    "<net name=",
    '<capacitor name="C_REF" capacitance="1uF" connections={{ pin1: "U1.VREF", pin2: "U1.VSS" }} /><net name=',
  )
  await writeFile(entry, corrected)
  const fixed = await runCommand(`tsci check firmware ${entry}`)
  expect(fixed.exitCode).toBe(0)
  expect(fixed.stdout).toContain("Errors: 0")
  expect(fixed.stdout).toContain("Firmware requirement pins checked: 1")
}, 30000)
