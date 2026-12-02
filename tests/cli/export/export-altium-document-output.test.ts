import { beforeAll, describe, expect, test } from "bun:test"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import JSZip from "jszip"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

describe("Altium export to a PCB document path (#5913)", () => {
  let pcbBytes: Buffer

  beforeAll(async () => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    const circuitPath = path.join(tmpDir, "outline-only.tsx")
    const outputPath = path.join(tmpDir, "board.PcbDoc")
    await writeFile(
      circuitPath,
      `export default () => <board width="50mm" height="30mm" />\n`,
    )

    const { exitCode, stderr } = await runCommand(
      `tsci export ${circuitPath} -f altium -o ${outputPath} --disable-parts-engine`,
    )
    // Keep command/setup failures outside test.failing so they cannot mask the bug.
    expect(exitCode).toBe(0)
    expect(stderr).toBe("")
    pcbBytes = await readFile(outputPath)
  }, 60_000)

  test("snapshots the actual output container and archive entries", async () => {
    const isZip = pcbBytes.subarray(0, 4).toString("hex") === "504b0304"
    const archive = isZip ? await JSZip.loadAsync(pcbBytes) : undefined
    expect({
      filename: "board.PcbDoc",
      container: isZip ? "ZIP project archive" : "native OLE/CFB document",
      signature: pcbBytes.subarray(0, 8).toString("hex"),
      archiveEntries: archive ? Object.keys(archive.files).sort() : [],
    }).toMatchSnapshot()
  })

  test.failing(
    "writes native PCB document bytes when -o ends in .PcbDoc",
    () => {
      expect(pcbBytes.subarray(0, 8).toString("hex")).toBe("d0cf11e0a1b11ae1")
      expect(pcbBytes.toString("latin1")).toContain("PCB 6.0 Binary")
    },
  )
})
