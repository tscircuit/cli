import { expect, test } from "bun:test"
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import JSZip from "jszip"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("export kicad_zip resolves static-asset STEP models from circuit subdirectory", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const subDir = path.join(tmpDir, "subdir")
  await mkdir(subDir, { recursive: true })

  const sourceStepPath = path.join(
    __dirname,
    "../assets/SW_Push_1P1T_NO_CK_KMR2.step",
  )
  await copyFile(
    sourceStepPath,
    path.join(subDir, "SW_Push_1P1T_NO_CK_KMR2.step"),
  )

  await writeFile(
    path.join(subDir, "board.tsx"),
    `
import stepUrl from "./SW_Push_1P1T_NO_CK_KMR2.step"

export default () => (
  <board width="30mm" height="20mm">
    <chip name="U1" footprint="soic8" pcbY={5} cadModel={<cadmodel modelUrl={stepUrl} stepUrl={stepUrl} />} />
  </board>
)
`,
  )

  const { stderr } = await runCommand(
    "tsci export subdir/board.tsx -f kicad_zip",
  )
  expect(stderr).not.toContain("Failed to load 3D model")

  const zipBuffer = await readFile(path.join(subDir, "board-kicad.zip"))
  const zip = await JSZip.loadAsync(zipBuffer)
  const allFiles = Object.keys(zip.files).filter((f) => !f.endsWith("/"))

  expect(allFiles).toContain(
    "3dmodels/board.3dshapes/SW_Push_1P1T_NO_CK_KMR2.step",
  )
  const content =
    await zip.files[
      "3dmodels/board.3dshapes/SW_Push_1P1T_NO_CK_KMR2.step"
    ]!.async("nodebuffer")
  expect(content.length).toBeGreaterThan(0)
}, 60_000)

test("build --kicad-project resolves relative STEP model paths from circuit subdirectory", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const subDir = path.join(tmpDir, "subdir")
  await mkdir(subDir, { recursive: true })

  const sourceStepPath = path.join(
    __dirname,
    "../assets/SW_Push_1P1T_NO_CK_KMR2.step",
  )
  await copyFile(
    sourceStepPath,
    path.join(subDir, "SW_Push_1P1T_NO_CK_KMR2.step"),
  )

  await writeFile(
    path.join(subDir, "literal-board.tsx"),
    `
export default () => (
  <board width="30mm" height="20mm">
    <chip
      name="U1"
      footprint="soic8"
      pcbY={5}
      cadModel={{ stepUrl: "./SW_Push_1P1T_NO_CK_KMR2.step" }}
    />
  </board>
)
`,
  )

  const { stderr } = await runCommand(
    "tsci build --kicad-project subdir/literal-board.tsx --disable-parts-engine",
  )
  expect(stderr).not.toContain("Failed to load 3D model")

  const copiedModelPath = path.join(
    tmpDir,
    "dist",
    "subdir",
    "literal-board",
    "kicad",
    "3dmodels",
    "literal-board.3dshapes",
    "SW_Push_1P1T_NO_CK_KMR2.step",
  )
  const stats = await stat(copiedModelPath)
  expect(stats.size).toBeGreaterThan(0)
}, 60_000)
