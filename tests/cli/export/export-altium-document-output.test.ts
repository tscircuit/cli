import { beforeAll, describe, expect, test } from "bun:test"
import { access, copyFile, readFile, writeFile } from "node:fs/promises"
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
    // Validate command/setup separately from the document assertions.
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

  test("writes native PCB document bytes when -o ends in .PcbDoc", () => {
    expect(pcbBytes.subarray(0, 8).toString("hex")).toBe("d0cf11e0a1b11ae1")
    expect(pcbBytes.toString("latin1")).toContain("PCB 6.0 Binary")
  })
})

const setupCircuitJsonFixture = async () => {
  const fixture = await getCliTestFixture()
  const circuitPath = path.join(fixture.tmpDir, "board.circuit.json")
  await copyFile(
    path.resolve(
      import.meta.dir,
      "../../fixtures/export/output-path-board.circuit.json",
    ),
    circuitPath,
  )
  return { ...fixture, circuitPath }
}

test.each([
  ["board.PCBDOC", "PCB 6.0 Binary"],
  ["board.SchDoc", "Schematic Capture Binary File"],
  ["board.SCHDOC", "Schematic Capture Binary File"],
])(
  "Altium export writes native document bytes to %s",
  async (filename, marker) => {
    const { tmpDir, circuitPath, runCommand } = await setupCircuitJsonFixture()
    const { exitCode, stderr } = await runCommand(
      `tsci export ${circuitPath} -f altium -o ${filename}`,
    )
    expect(exitCode).toBe(0)
    expect(stderr).toBe("")
    const bytes = await readFile(path.join(tmpDir, filename))
    expect(bytes.subarray(0, 8).toString("hex")).toBe("d0cf11e0a1b11ae1")
    expect(bytes.toString("latin1")).toContain(marker!)
  },
)

test.each(["project.ZIP", "project"])(
  "Altium export preserves project archives at %s",
  async (filename) => {
    const { tmpDir, circuitPath, runCommand } = await setupCircuitJsonFixture()
    const { exitCode, stderr } = await runCommand(
      `tsci export ${circuitPath} -f altium -o ${filename}`,
    )
    expect(exitCode).toBe(0)
    expect(stderr).toBe("")
    const archive = await JSZip.loadAsync(
      await readFile(path.join(tmpDir, filename)),
    )
    expect(Object.keys(archive.files).sort()).toEqual([
      "README.txt",
      "board.circuit.PcbDoc",
      "board.circuit.PrjPcb",
      "board.circuit.SchDoc",
    ])
  },
)

test.each(["board.PrjPcb", "board.txt"])(
  "Altium export rejects unsupported output %s without writing a file",
  async (filename) => {
    const { tmpDir, circuitPath, runCommand } = await setupCircuitJsonFixture()
    const { exitCode, stdout, stderr } = await runCommand(
      `tsci export ${circuitPath} -f altium -o ${filename}`,
    )
    expect(exitCode).toBe(1)
    expect(stdout).toBe("")
    expect(stderr).toContain(".zip, .PcbDoc, or .SchDoc")
    await expect(access(path.join(tmpDir, filename))).rejects.toMatchObject({
      code: "ENOENT",
    })
  },
)

test("Altium export rejects a multi-sheet SchDoc and preserves all sheets in a ZIP", async () => {
  const { tmpDir, circuitPath, runCommand } = await setupCircuitJsonFixture()
  const circuitJson = JSON.parse(await readFile(circuitPath, "utf8"))
  for (const [index, name] of ["power", "control"].entries()) {
    circuitJson.push({
      type: "schematic_sheet",
      schematic_sheet_id: `schematic_sheet_${index}`,
      name,
      sheet_index: index,
    })
  }
  await writeFile(circuitPath, JSON.stringify(circuitJson))

  const result = await runCommand(
    `tsci export ${circuitPath} -f altium -o board.SchDoc`,
  )
  expect(result.exitCode).toBe(1)
  expect(result.stdout).toBe("")
  expect(result.stderr).toContain("exactly one schematic sheet")
  expect(result.stderr).toContain(".zip")
  await expect(access(path.join(tmpDir, "board.SchDoc"))).rejects.toMatchObject(
    {
      code: "ENOENT",
    },
  )

  const zipResult = await runCommand(
    `tsci export ${circuitPath} -f altium -o project.zip`,
  )
  expect(zipResult.exitCode).toBe(0)
  expect(zipResult.stderr).toBe("")
  const archive = await JSZip.loadAsync(
    await readFile(path.join(tmpDir, "project.zip")),
  )
  expect(
    Object.keys(archive.files).filter((name) => name.endsWith(".SchDoc")),
  ).toHaveLength(3)
}, 60_000)
