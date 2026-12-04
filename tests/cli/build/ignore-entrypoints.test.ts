import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, symlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { getBuildEntrypoints } from "cli/build/get-build-entrypoints"
import {
  loadProjectConfigSync,
  loadRuntimeProjectConfig,
} from "lib/project-config"
import { projectConfigSchema } from "lib/project-config/project-config-schema"
import {
  findBoardFiles,
  findBoardFilesAsync,
} from "lib/shared/find-board-files"
import jsonSchema from "../../../types/tscircuit.config.schema.json"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const validBoardCode = `
export default () => (
  <board width="10mm" height="10mm">
    <resistor name="R1" resistance="1k" footprint="0402" />
  </board>
)
`

const brokenBoardCode = `
export default () => {
  throw new Error("Broken board entrypoint should have been ignored")
}
`

test("ignoreEntrypoints is supported in projectConfigSchema and JSON schema", async () => {
  const { tmpDir } = await getCliTestFixture()

  await writeFile(
    path.join(tmpDir, "tscircuit.config.json"),
    JSON.stringify({
      ignoreEntrypoints: ["boards/broken/broken.circuit.tsx", "boards/wip/**"],
    }),
  )

  expect(
    projectConfigSchema.parse({
      ignoreEntrypoints: ["boards/broken.circuit.tsx"],
    }).ignoreEntrypoints,
  ).toEqual(["boards/broken.circuit.tsx"])
  expect(
    (jsonSchema.properties as Record<string, unknown>).ignoreEntrypoints,
  ).toBeDefined()
  expect(loadProjectConfigSync(tmpDir)?.ignoreEntrypoints).toEqual([
    "boards/broken/broken.circuit.tsx",
    "boards/wip/**",
  ])
  expect((await loadRuntimeProjectConfig(tmpDir))?.ignoreEntrypoints).toEqual([
    "boards/broken/broken.circuit.tsx",
    "boards/wip/**",
  ])
})

test("findBoardFiles and getBuildEntrypoints exclude exact paths, directories, and globs in ignoreEntrypoints", async () => {
  const { tmpDir } = await getCliTestFixture()

  const validBoardPath = path.join(
    tmpDir,
    "boards",
    "valid",
    "valid.circuit.tsx",
  )
  const exactIgnoredPath = path.join(
    tmpDir,
    "boards",
    "broken-exact",
    "broken.circuit.tsx",
  )
  const dirIgnoredPath = path.join(
    tmpDir,
    "boards",
    "broken-dir",
    "nested.board.tsx",
  )
  const globIgnoredPath = path.join(
    tmpDir,
    "boards",
    "experimental",
    "wip-sensor.circuit.tsx",
  )

  for (const filePath of [
    validBoardPath,
    exactIgnoredPath,
    dirIgnoredPath,
    globIgnoredPath,
  ]) {
    await mkdir(path.dirname(filePath), { recursive: true })
    await writeFile(filePath, validBoardCode)
  }

  await writeFile(
    path.join(tmpDir, "package.json"),
    JSON.stringify({ name: "multi-board-repo" }),
  )
  await writeFile(
    path.join(tmpDir, "tscircuit.config.json"),
    JSON.stringify({
      ignoreEntrypoints: [
        "./boards/broken-exact/broken.circuit.tsx",
        "boards/broken-dir",
        "**/wip-*.circuit.tsx",
      ],
    }),
  )

  expect(findBoardFiles({ projectDir: tmpDir })).toEqual([validBoardPath])
  expect(await findBoardFilesAsync({ projectDir: tmpDir })).toEqual([
    validBoardPath,
  ])

  const projectEntrypoints = await getBuildEntrypoints({ rootDir: tmpDir })
  expect(projectEntrypoints.circuitFiles).toEqual([validBoardPath])

  const dirEntrypoints = await getBuildEntrypoints({
    rootDir: tmpDir,
    fileOrDir: "boards",
  })
  expect(dirEntrypoints.circuitFiles).toEqual([validBoardPath])

  const explicitFileEntrypoint = await getBuildEntrypoints({
    rootDir: tmpDir,
    fileOrDir: "boards/broken-exact/broken.circuit.tsx",
  })
  expect(explicitFileEntrypoint.circuitFiles).toEqual([exactIgnoredPath])
})

test("tsci build skips broken boards listed in tscircuit.config.json ignoreEntrypoints", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()

  const okBoard = path.join(tmpDir, "boards", "working", "working.circuit.tsx")
  const brokenBoard = path.join(
    tmpDir,
    "boards",
    "broken",
    "broken.circuit.tsx",
  )
  await mkdir(path.dirname(okBoard), { recursive: true })
  await mkdir(path.dirname(brokenBoard), { recursive: true })
  await writeFile(okBoard, validBoardCode)
  await writeFile(brokenBoard, brokenBoardCode)
  await symlink(
    path.resolve(process.cwd(), "node_modules"),
    path.join(tmpDir, "node_modules"),
    "junction",
  )
  await writeFile(
    path.join(tmpDir, "package.json"),
    JSON.stringify({ name: "sparkfun-like-repo" }),
  )
  await writeFile(
    path.join(tmpDir, "tscircuit.config.json"),
    JSON.stringify({
      ignoreEntrypoints: ["boards/broken/broken.circuit.tsx"],
    }),
  )

  const { exitCode } = await runCommand("tsci build")
  expect(exitCode).toBe(0)
  expect(
    existsSync(
      path.join(tmpDir, "dist", "boards", "working", "working", "circuit.json"),
    ),
  ).toBe(true)
  expect(
    existsSync(
      path.join(tmpDir, "dist", "boards", "broken", "broken", "circuit.json"),
    ),
  ).toBe(false)
}, 60_000)
