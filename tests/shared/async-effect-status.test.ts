import { expect, test } from "bun:test"
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { generateCircuitJson } from "lib/shared/generate-circuit-json"
import { getPlatformConfigWithCliDefaults } from "lib/shared/get-platform-config-with-cli-defaults"

test("reports a pending supplier lookup again after shorter effects finish", async () => {
  const projectDir = mkdtempSync(path.join(tmpdir(), "render-status-"))
  const lookup = "get-supplier-part-numbers"
  const statuses: Array<string | null> = []
  const pending = Promise.withResolvers<void>()
  // Release on failure too, so a missing update cannot hang the test.
  const timeout = setTimeout(() => pending.resolve(), 3000)
  try {
    symlinkSync(
      path.resolve("node_modules"),
      path.join(projectDir, "node_modules"),
      "junction",
    )
    const filePath = path.join(projectDir, "index.circuit.tsx")
    writeFileSync(
      filePath,
      `export default () => (
        <board width="10mm" height="10mm">
          <resistor name="R1" resistance="1k" footprint="0402" pcbX={-3} />
          <capacitor name="C1" capacitance="1000pF" footprint="0402" pcbX={3} />
          <trace from=".R1 > .pin1" to=".C1 > .pin1" />
        </board>
      )`,
    )
    const platformConfig = getPlatformConfigWithCliDefaults(
      {
        checkAvailability: false,
        partsEngine: {
          findPart: async () => {
            await pending.promise
            return {}
          },
        },
      },
      { projectDir },
    )
    await generateCircuitJson({
      filePath,
      projectDir,
      platformConfig,
      onAsyncEffectStatus: (name) => {
        if (name === lookup && statuses.includes(lookup)) pending.resolve()
        statuses.push(name)
      },
    })
    const first = statuses.indexOf(lookup)
    expect(first).toBeGreaterThanOrEqual(0)
    expect(statuses.lastIndexOf(lookup)).toBeGreaterThan(first + 1)
    expect(statuses.slice(-2)).toEqual([lookup, null])
    expect(statuses.every((name, i) => name !== statuses[i - 1])).toBe(true)
  } finally {
    clearTimeout(timeout)
    pending.resolve()
    rmSync(projectDir, { recursive: true, force: true })
  }
})
