import { expect, test } from "bun:test"
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import path from "node:path"
import JSZip from "jszip"
import { getCliTestFixture } from "../fixtures/get-cli-test-fixture"

const childSchematicFiles = ["power.kicad_sch", "control.kicad_sch"]

function expectSheetComponent({
  schematic,
  expectedReference,
  excludedReference,
}: {
  schematic: string
  expectedReference: string
  excludedReference: string
}) {
  expect(schematic).toContain(`(property "Reference" "${expectedReference}"`)
  expect(schematic).not.toContain(
    `(property "Reference" "${excludedReference}"`,
  )
}

async function createReproduction() {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await copyFile(
    path.join(
      import.meta.dir,
      "../fixtures/assets/kicad-hierarchical-sheets/index.tsx",
    ),
    path.join(tmpDir, "index.tsx"),
  )
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  return { tmpDir, runCommand }
}

for (const { output, powerFile } of [
  { output: undefined, powerFile: "power.kicad_sch" },
  { output: "exports/power.kicad_sch", powerFile: "power_2.kicad_sch" },
]) {
  test(`kicad_sch writes the sheets linked from ${output ?? "the default root"}`, async () => {
    const { tmpDir, runCommand } = await createReproduction()
    const root = path.join(tmpDir, output ?? "index.kicad_sch")
    const directory = path.dirname(root)
    if (output) await mkdir(directory)

    const result = await runCommand(
      `tsci export index.tsx -f kicad_sch --disable-parts-engine${output ? ` -o ${output}` : ""}`,
    )
    expect(result.exitCode).toBe(0)
    const schematic = await readFile(root, "utf8")
    expect(schematic).toContain(`(property "Sheetfile" "${powerFile}"`)
    expect(schematic).toContain('(property "Sheetfile" "control.kicad_sch"')
    expect(schematic).not.toContain(
      `(property "Sheetfile" "${path.basename(root)}"`,
    )
    expectSheetComponent({
      schematic: await readFile(path.join(directory, powerFile), "utf8"),
      expectedReference: "R1",
      excludedReference: "C1",
    })
    expectSheetComponent({
      schematic: await readFile(
        path.join(directory, "control.kicad_sch"),
        "utf8",
      ),
      expectedReference: "C1",
      excludedReference: "R1",
    })
  }, 60_000)
}

test("kicad_sch preserves an existing child and rolls back new sheets on failure", async () => {
  const { tmpDir, runCommand } = await createReproduction()
  const existing = path.join(tmpDir, "control.kicad_sch")
  await writeFile(existing, "unrelated schematic")
  const result = await runCommand(
    "tsci export index.tsx -f kicad_sch --disable-parts-engine",
  )
  expect(result.exitCode).toBe(1)
  expect(result.stderr).toContain("control.kicad_sch")
  expect(result.stdout).not.toContain("Exported to")
  expect(await readFile(existing, "utf8")).toBe("unrelated schematic")
  const files = await readdir(tmpDir)
  expect(files).not.toContain("index.kicad_sch")
  expect(files).not.toContain("power.kicad_sch")
}, 60_000)

test("kicad_zip includes every hierarchical child schematic", async () => {
  const { tmpDir, runCommand } = await createReproduction()
  const result = await runCommand("tsci export index.tsx -f kicad_zip")
  expect(result.exitCode).toBe(0)

  const zip = await JSZip.loadAsync(
    await readFile(path.join(tmpDir, "index-kicad.zip")),
  )
  const zipFiles = Object.keys(zip.files)
  const rootSchematic = await zip.file("index.kicad_sch")!.async("string")

  for (const childFile of childSchematicFiles) {
    expect(rootSchematic).toContain(childFile)
    expect(zipFiles).toContain(childFile)
  }

  const powerSchematic = await zip.file("power.kicad_sch")!.async("string")
  const controlSchematic = await zip.file("control.kicad_sch")!.async("string")
  expectSheetComponent({
    schematic: powerSchematic,
    expectedReference: "R1",
    excludedReference: "C1",
  })
  expectSheetComponent({
    schematic: controlSchematic,
    expectedReference: "C1",
    excludedReference: "R1",
  })
}, 60_000)

test("build --kicad-project writes every hierarchical child schematic", async () => {
  const { tmpDir, runCommand } = await createReproduction()
  const result = await runCommand("tsci build index.tsx --kicad-project")
  expect(result.exitCode).toBe(0)

  const projectDir = path.join(tmpDir, "dist", "index", "kicad")
  const projectFiles = await readdir(projectDir)
  const rootSchematic = await readFile(
    path.join(projectDir, "index.kicad_sch"),
    "utf8",
  )

  for (const childFile of childSchematicFiles) {
    expect(rootSchematic).toContain(childFile)
    expect(projectFiles).toContain(childFile)
  }

  const powerSchematic = await readFile(
    path.join(projectDir, "power.kicad_sch"),
    "utf8",
  )
  const controlSchematic = await readFile(
    path.join(projectDir, "control.kicad_sch"),
    "utf8",
  )
  expectSheetComponent({
    schematic: powerSchematic,
    expectedReference: "R1",
    excludedReference: "C1",
  })
  expectSheetComponent({
    schematic: controlSchematic,
    expectedReference: "C1",
    excludedReference: "R1",
  })
}, 60_000)

test("build --kicad-project-zip includes every hierarchical child schematic", async () => {
  const { tmpDir, runCommand } = await createReproduction()
  const result = await runCommand("tsci build index.tsx --kicad-project-zip")
  expect(result.exitCode).toBe(0)

  const zip = await JSZip.loadAsync(
    await readFile(path.join(tmpDir, "dist", "index", "index-kicad.zip")),
  )
  const zipFiles = Object.keys(zip.files)
  const rootSchematic = await zip.file("index.kicad_sch")!.async("string")

  for (const childFile of childSchematicFiles) {
    expect(rootSchematic).toContain(childFile)
    expect(zipFiles).toContain(childFile)
  }

  const powerSchematic = await zip.file("power.kicad_sch")!.async("string")
  const controlSchematic = await zip.file("control.kicad_sch")!.async("string")
  expectSheetComponent({
    schematic: powerSchematic,
    expectedReference: "R1",
    excludedReference: "C1",
  })
  expectSheetComponent({
    schematic: controlSchematic,
    expectedReference: "C1",
    excludedReference: "R1",
  })
}, 60_000)
