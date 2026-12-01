import { expect, test } from "bun:test"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../fixtures/get-cli-test-fixture"
import { getBuildEntrypoints } from "../../cli/build/get-build-entrypoints"
import "bun-match-svg"

const createTiPlatformConfigModule = ({
  includeBoardFiles,
  extraFields = "",
}: {
  includeBoardFiles?: string[]
  extraFields?: string
} = {}) => {
  const includeBoardFilesField = includeBoardFiles
    ? `  includeBoardFiles: ${JSON.stringify(includeBoardFiles)},\n`
    : ""

  return [
    "export default {",
    includeBoardFilesField,
    extraFields,
    "  platformConfig: {",
    "    footprintLibraryMap: {",
    "      ti: async () => ({",
    "        footprintCircuitJson: [",
    "          {",
    '            type: "source_component",',
    '            source_component_id: "source_component_0",',
    '            ftype: "simple_chip",',
    '            name: "U1"',
    "          },",
    "          {",
    '            type: "source_port",',
    '            source_port_id: "source_port_0",',
    '            source_component_id: "source_component_0",',
    '            name: "pin1",',
    "            pin_number: 1,",
    '            port_hints: ["1"]',
    "          },",
    "          {",
    '            type: "source_port",',
    '            source_port_id: "source_port_1",',
    '            source_component_id: "source_component_0",',
    '            name: "pin2",',
    "            pin_number: 2,",
    '            port_hints: ["2"]',
    "          },",
    "          {",
    '            type: "pcb_component",',
    '            pcb_component_id: "pcb_component_0",',
    '            source_component_id: "source_component_0",',
    "            center: { x: 0, y: 0 },",
    "            width: 2,",
    "            height: 2,",
    '            layer: "top",',
    "            rotation: 0,",
    "            obstructs_within_bounds: true",
    "          },",
    "          {",
    '            type: "pcb_port",',
    '            pcb_port_id: "pcb_port_0",',
    '            source_port_id: "source_port_0",',
    '            pcb_component_id: "pcb_component_0",',
    "            x: -0.6,",
    "            y: 0,",
    '            layers: ["top"]',
    "          },",
    "          {",
    '            type: "pcb_smtpad",',
    '            pcb_smtpad_id: "pcb_smtpad_0",',
    '            pcb_component_id: "pcb_component_0",',
    '            shape: "rect",',
    '            port_hints: ["1"],',
    "            x: -0.6,",
    "            y: 0,",
    "            width: 0.5,",
    "            height: 1,",
    '            layer: "top",',
    "            rotation: 0",
    "          },",
    "          {",
    '            type: "pcb_port",',
    '            pcb_port_id: "pcb_port_1",',
    '            source_port_id: "source_port_1",',
    '            pcb_component_id: "pcb_component_0",',
    "            x: 0.6,",
    "            y: 0,",
    '            layers: ["top"]',
    "          },",
    "          {",
    '            type: "pcb_smtpad",',
    '            pcb_smtpad_id: "pcb_smtpad_1",',
    '            pcb_component_id: "pcb_component_0",',
    '            shape: "rect",',
    '            port_hints: ["2"],',
    "            x: 0.6,",
    "            y: 0,",
    "            width: 0.5,",
    "            height: 1,",
    '            layer: "top",',
    "            rotation: 0",
    "          }",
    "        ]",
    "      })",
    "    }",
    "  }",
    "}",
    "",
  ].join("\n")
}

const tiBoardCircuitCode = `
export default () => (
  <board width="10mm" height="10mm">
    <chip name="U1" footprint="ti:MSP430" />
  </board>
)`

test("getBuildEntrypoints uses tscircuit.config.ts includeBoardFiles and preview paths", async () => {
  const { tmpDir } = await getCliTestFixture()

  await mkdir(join(tmpDir, "boards"), { recursive: true })
  await mkdir(join(tmpDir, "preview"), { recursive: true })
  await writeFile(
    join(tmpDir, "package.json"),
    JSON.stringify({ name: "runtime-entrypoints-test" }),
  )
  await writeFile(
    join(tmpDir, "tscircuit.config.ts"),
    [
      "export default {",
      '  includeBoardFiles: ["boards/**/*.board.tsx"],',
      '  previewComponentPath: "preview/preview.tsx",',
      '  siteDefaultComponentPath: "preview/site.tsx",',
      "}",
      "",
    ].join("\n"),
  )
  await writeFile(
    join(tmpDir, "boards", "picked.board.tsx"),
    tiBoardCircuitCode,
  )
  await writeFile(join(tmpDir, "ignored.board.tsx"), tiBoardCircuitCode)

  const entrypoints = await getBuildEntrypoints({ rootDir: tmpDir })

  expect(entrypoints.projectDir).toBe(tmpDir)
  expect(entrypoints.previewComponentPath).toBe(
    join(tmpDir, "preview", "preview.tsx"),
  )
  expect(entrypoints.siteDefaultComponentPath).toBe(
    join(tmpDir, "preview", "site.tsx"),
  )
  expect(entrypoints.circuitFiles).toEqual([
    join(tmpDir, "boards", "picked.board.tsx"),
  ])
})

test("export circuit-json consumes runtime platformConfig from tscircuit.config.ts", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuitPath = join(tmpDir, "index.circuit.tsx")

  await writeFile(circuitPath, tiBoardCircuitCode)
  await writeFile(
    join(tmpDir, "tscircuit.config.ts"),
    createTiPlatformConfigModule(),
  )

  const { stderr, exitCode } = await runCommand(
    `tsci export ${circuitPath} -f circuit-json`,
  )

  expect(exitCode).toBe(0)
  expect(stderr).toBe("")

  const circuitJson = JSON.parse(
    await readFile(join(tmpDir, "index.circuit.circuit.json"), "utf-8"),
  )

  expect(
    circuitJson.some((element: any) => element.type === "pcb_smtpad"),
  ).toBe(true)
}, 30_000)

test("snapshot command consumes runtime platformConfig from tscircuit.config.ts", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuitPath = join(tmpDir, "index.circuit.tsx")

  await writeFile(circuitPath, tiBoardCircuitCode)
  await writeFile(
    join(tmpDir, "tscircuit.config.ts"),
    createTiPlatformConfigModule(),
  )

  const { stdout, stderr, exitCode } = await runCommand(
    `tsci snapshot --update`,
  )

  expect(stderr).toBe("")
  expect(stdout).toContain("Created snapshots")

  const snapshotDir = join(tmpDir, "__snapshots__")
  const pcbSnapshot = Bun.file(join(snapshotDir, "index.circuit-pcb.snap.svg"))
  const schematicSnapshot = Bun.file(
    join(snapshotDir, "index.circuit-schematic.snap.svg"),
  )
  expect(pcbSnapshot.text()).toMatchSvgSnapshot(import.meta.path, "pcb")
  expect(schematicSnapshot.text()).toMatchSvgSnapshot(
    import.meta.path,
    "schematic",
  )
})
