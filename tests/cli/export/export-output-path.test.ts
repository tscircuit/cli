import { expect, test } from "bun:test"
import { access, copyFile, mkdir, readFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const fixturePath = path.resolve(
  import.meta.dir,
  "../../fixtures/export/output-path-board.circuit.json",
)

const setupExportFixture = async (
  subdir = "project",
  fileName = "board.circuit.json",
) => {
  const fixture = await getCliTestFixture()
  const projectDir = path.join(fixture.tmpDir, subdir)
  const circuitPath = path.join(projectDir, fileName)
  await mkdir(projectDir, { recursive: true })
  await copyFile(fixturePath, circuitPath)
  return { ...fixture, projectDir, circuitPath }
}

test("export preserves an absolute POSIX/OS GLB output path", async () => {
  const { tmpDir, circuitPath, runCommand } = await setupExportFixture()
  const outputPath = path.join(tmpDir, "absolute-board.glb")

  const { stdout, stderr, exitCode } = await runCommand(
    `tsci export ${circuitPath} --format glb --output ${outputPath}`,
  )

  expect(exitCode).toBe(0)
  expect(stderr).toBe("")
  expect(path.isAbsolute(outputPath)).toBe(true)
  expect((await readFile(outputPath)).subarray(0, 4).toString()).toBe("glTF")
  expect(stdout.trim()).toBe(`Exported to ${outputPath}!`)
})

test("export resolves a nested relative --output path from the current working directory", async () => {
  const { tmpDir, projectDir, circuitPath, runCommand } =
    await setupExportFixture()
  const relativeOutputPath = "exports/relative-board.circuit.json"
  const expectedOutputPath = path.join(tmpDir, relativeOutputPath)
  await mkdir(path.dirname(expectedOutputPath), { recursive: true })

  const { stdout, stderr, exitCode } = await runCommand(
    `tsci export ${circuitPath} --format circuit-json --output ${relativeOutputPath}`,
  )

  expect(exitCode).toBe(0)
  expect(stderr).toBe("")
  expect(JSON.parse(await readFile(expectedOutputPath, "utf8"))).toEqual(
    JSON.parse(await readFile(fixturePath, "utf8")),
  )
  await expect(
    access(path.join(projectDir, relativeOutputPath)),
  ).rejects.toMatchObject({ code: "ENOENT" })
  expect(stdout.trim()).toBe(`Exported to ${expectedOutputPath}!`)
})

test("export resolves a filename -o path from the working directory for dist/index/circuit.json", async () => {
  const { tmpDir, projectDir, runCommand } = await setupExportFixture(
    path.join("dist", "index"),
    "circuit.json",
  )
  const expectedOutputPath = path.join(tmpDir, "board.svg")

  const { stdout, stderr, exitCode } = await runCommand(
    "tsci export dist/index/circuit.json -f pcb-svg -o board.svg",
  )

  expect(exitCode).toBe(0)
  expect(stderr).toBe("")
  expect(await readFile(expectedOutputPath, "utf8")).toContain("<svg")
  await expect(
    access(path.join(projectDir, "board.svg")),
  ).rejects.toMatchObject({ code: "ENOENT" })
  expect(stdout.trim()).toBe(`Exported to ${expectedOutputPath}!`)
})

test("export defaults to the input file directory when -o is omitted", async () => {
  const { projectDir, runCommand } = await setupExportFixture(
    path.join("dist", "index"),
    "circuit.json",
  )
  const expectedOutputPath = path.join(projectDir, "circuit-pcb.svg")

  const { stdout, stderr, exitCode } = await runCommand(
    "tsci export dist/index/circuit.json -f pcb-svg",
  )

  expect(exitCode).toBe(0)
  expect(stderr).toBe("")
  expect(await readFile(expectedOutputPath, "utf8")).toContain("<svg")
  expect(stdout.trim()).toBe(
    "Exported to dist/index/circuit-pcb.svg!".replace(/\//g, path.sep),
  )
})
