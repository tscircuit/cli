import { expect, mock, spyOn, test } from "bun:test"
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import type { AnyCircuitElement } from "circuit-json"
import JSZip from "jszip"
import { exportSnippet } from "lib/shared/export-snippet"
import supplierFootprint from "../fixtures/real-supplier-orientation/C916374.circuit.json"

test("source export prepares supplier rows before CSV serialization on both layers", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "tsci-tsx-supplier-rows-"))
  const filePath = path.join(dir, "board.circuit.tsx")
  const source = `export default () => (
    <board width="24mm" height="16mm" routingDisabled>
      <chip name="U1" footprint="sot23" pcbX={-3} pcbY={-4} pcbRotation={90} layer="top" supplierPartNumbers={{ jlcpcb: ["C916374"] }} />
      <chip name="U2" footprint="sot23" pcbX={3} pcbY={-4} pcbRotation={90} layer="bottom" supplierPartNumbers={{ jlcpcb: ["C916374"] }} />
    </board>
  )`
  const warnings = spyOn(console, "warn").mockImplementation(() => {})
  const fetchPartCircuitJson = mock(
    async () => supplierFootprint as AnyCircuitElement[],
  )
  try {
    await symlink(path.resolve("node_modules"), path.join(dir, "node_modules"))
    await writeFile(filePath, source)
    let output: Buffer | undefined
    let exitCode: number | undefined
    await exportSnippet({
      filePath,
      format: "gerbers",
      writeFile: false,
      platformConfig: {
        partsEngine: { findPart: async () => ({}), fetchPartCircuitJson },
      },
      onExit: (code) => {
        exitCode = code
      },
      onError: (message) => {
        throw new Error(message)
      },
      onSuccess: ({ outputContent }) => {
        output = outputContent as Buffer
      },
    })
    expect(exitCode).toBe(0)
    expect(await readFile(filePath, "utf8")).toBe(source)
    expect(fetchPartCircuitJson).toHaveBeenCalled()
    const zip = await JSZip.loadAsync(output!)
    expect(await zip.file("pick_and_place.csv")!.async("string")).toBe(
      "Designator,Mid X,Mid Y,Layer,Rotation\r\nU1,-3.000,-4.000,top,270\r\nU2,3.000,-4.000,bottom,90",
    )
  } finally {
    warnings.mockRestore()
    await rm(dir, { recursive: true, force: true })
  }
})
