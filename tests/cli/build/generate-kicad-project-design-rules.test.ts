import { expect, test } from "bun:test"
import fs from "node:fs"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import JSZip from "jszip"
import { generateKicadProject } from "../../../cli/build/generate-kicad-project"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("generateKicadProject preserves explicit board design rules in .kicad_pro", async () => {
  const tmpOutDir = await mkdtemp(path.join(os.tmpdir(), "kicad-pro-rules-"))
  try {
    const circuitJson = [
      {
        type: "pcb_board",
        pcb_board_id: "board_0",
        center: { x: 0, y: 0 },
        width: 12,
        height: 12,
        thickness: 1.6,
        num_layers: 2,
        min_trace_width: 0.25,
        min_board_edge_clearance: 0.3,
        min_via_pad_diameter: 0.45,
        min_via_hole_diameter: 0.25,
        min_trace_to_pad_edge_clearance: 0.15,
        min_trace_to_hole_edge_clearance: 0.2,
      },
    ]

    const project = await generateKicadProject({
      circuitJson,
      outputDir: tmpOutDir,
      projectName: "  custom-board  ",
      writeFiles: true,
    })

    expect(project.projectName).toBe("custom-board")
    const proJson = JSON.parse(project.proContent)
    expect(proJson.head.generator).toBe("circuit-json-to-kicad")
    expect(proJson.head.project_name).toBe("custom-board")
    expect(proJson.board.last_opened_board).toBe("custom-board.kicad_pcb")
    expect(proJson.board.design_settings.rules.min_track_width).toBe(0.25)
    expect(proJson.board.design_settings.rules.min_copper_edge_clearance).toBe(
      0.3,
    )
    expect(proJson.board.design_settings.rules.min_via_diameter).toBe(0.45)
    expect(proJson.board.design_settings.rules.min_through_hole_diameter).toBe(
      0.25,
    )
    expect(proJson.board.design_settings.rules.min_hole_clearance).toBe(0.2)
    expect(proJson.net_settings.classes[0].track_width).toBe(0.25)
    expect(proJson.net_settings.classes[0].clearance).toBe(0.15)

    const writtenProContent = await readFile(
      path.join(tmpOutDir, "custom-board.kicad_pro"),
      "utf-8",
    )
    expect(writtenProContent).toBe(project.proContent)
  } finally {
    await rm(tmpOutDir, { recursive: true, force: true })
  }
})

test("tsci build --kicad-project and --kicad-project-zip preserve board design rules", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()

  const circuitPath = path.join(tmpDir, "board.tsx")
  await writeFile(
    circuitPath,
    `
export default () => (
  <board
    width="12mm"
    height="12mm"
    minTraceWidth={0.25}
    minBoardEdgeClearance={0.3}
  >
    <resistor name="R1" resistance="1k" footprint="0402" pcbX={0} pcbY={0} />
  </board>
)
`,
  )

  await writeFile(
    path.join(tmpDir, "package.json"),
    JSON.stringify({ type: "module", dependencies: { react: "^19.1.0" } }),
  )

  await runCommand("tsci install")

  const { stderr } = await runCommand(
    `tsci build --kicad-project --kicad-project-zip ${circuitPath}`,
  )
  expect(stderr).toBe("")

  const diskProPath = path.join(
    tmpDir,
    "dist",
    "board",
    "kicad",
    "board.kicad_pro",
  )
  expect(fs.existsSync(diskProPath)).toBe(true)
  const diskProJson = JSON.parse(await readFile(diskProPath, "utf-8"))
  expect(diskProJson.board.design_settings.rules.min_track_width).toBe(0.25)
  expect(
    diskProJson.board.design_settings.rules.min_copper_edge_clearance,
  ).toBe(0.3)

  const zipPath = path.join(tmpDir, "dist", "board", "board-kicad.zip")
  expect(fs.existsSync(zipPath)).toBe(true)
  const zip = await JSZip.loadAsync(fs.readFileSync(zipPath))
  const zipProEntry = zip.file("board.kicad_pro")
  expect(zipProEntry).not.toBeNull()
  const zipProJson = JSON.parse(await zipProEntry!.async("string"))
  expect(zipProJson.board.design_settings.rules.min_track_width).toBe(0.25)
  expect(zipProJson.board.design_settings.rules.min_copper_edge_clearance).toBe(
    0.3,
  )
}, 60_000)
