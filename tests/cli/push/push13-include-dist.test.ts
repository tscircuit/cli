import { test, expect } from "bun:test"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { getMissing3dPreview } from "lib/shared/get-missing-3d-preview"
import * as fs from "node:fs"
import * as path from "node:path"

test("should NOT upload dist directory by default", async () => {
  const { tmpDir, runCommand, registryDb } = await getCliTestFixture({
    loggedIn: true,
  })
  const snippetFilePath = path.resolve(tmpDir, "snippet.tsx")

  fs.writeFileSync(snippetFilePath, "// Snippet content")
  fs.writeFileSync(
    path.resolve(tmpDir, "package.json"),
    JSON.stringify({ name: "@tsci/test-user.test-package", version: "1.0.0" }),
  )

  fs.mkdirSync(path.resolve(tmpDir, "dist"))
  fs.writeFileSync(path.resolve(tmpDir, "dist/index.js"), "// Built content")
  fs.writeFileSync(path.resolve(tmpDir, "dist/index.d.ts"), "// Type defs")

  const { stdout, stderr } = await runCommand(`tsci push ${snippetFilePath}`)

  const uploadedPaths = registryDb.packageFiles.map((file) => file.file_path)
  expect(uploadedPaths).not.toContain("dist/index.js")
  expect(uploadedPaths).not.toContain("dist/index.d.ts")
  expect(stdout).toContain("published!")
  expect(stderr).toBe("")
}, 30_000)

test("should upload dist directory when --include-dist flag is passed", async () => {
  const { tmpDir, runCommand, registryDb } = await getCliTestFixture({
    loggedIn: true,
  })
  const snippetFilePath = path.resolve(tmpDir, "snippet.tsx")

  fs.writeFileSync(snippetFilePath, "// Snippet content")
  fs.writeFileSync(
    path.resolve(tmpDir, "package.json"),
    JSON.stringify({ name: "@tsci/test-user.test-package", version: "1.0.0" }),
  )

  fs.mkdirSync(path.resolve(tmpDir, "dist"))
  fs.writeFileSync(path.resolve(tmpDir, "dist/index.js"), "// Built content")
  fs.writeFileSync(path.resolve(tmpDir, "dist/index.d.ts"), "// Type defs")

  const { stdout, stderr } = await runCommand(
    `tsci push ${snippetFilePath} --include-dist`,
  )

  const uploadedPaths = registryDb.packageFiles.map((file) => file.file_path)
  expect(uploadedPaths).toContain("dist/index.js")
  expect(uploadedPaths).toContain("dist/index.d.ts")
  expect(stdout).toContain("published!")
  expect(stderr).toBe("")
}, 30_000)

test("should use the uploaded dist as the build instead of a cloud build with --include-dist", async () => {
  const { tmpDir, runCommand, registryDb } = await getCliTestFixture({
    loggedIn: true,
  })
  const snippetFilePath = path.resolve(tmpDir, "snippet.tsx")

  fs.writeFileSync(snippetFilePath, "// Snippet content")
  fs.writeFileSync(
    path.resolve(tmpDir, "package.json"),
    JSON.stringify({ name: "@tsci/test-user.test-package", version: "1.0.0" }),
  )

  fs.mkdirSync(path.resolve(tmpDir, "dist"))
  fs.writeFileSync(path.resolve(tmpDir, "dist/circuit.json"), "[]")

  const { stdout, stderr } = await runCommand(
    `tsci push ${snippetFilePath} --include-dist`,
  )

  expect(stderr).toBe("")
  expect(stdout).toContain("skipping cloud build")
  expect(stdout).toContain("published!")

  // A cloud build would discard the uploaded circuit json and rebuild it
  const uploadedPaths = registryDb.packageFiles.map((file) => file.file_path)
  expect(uploadedPaths).toContain("dist/circuit.json")

  const release = registryDb.packageReleases.find(
    (release) => release.version === "1.0.0",
  )!
  const builds = registryDb.getPackageBuildsByReleaseId(
    release.package_release_id,
  )
  expect(builds).toHaveLength(1)
  expect(builds[0].build_source).toBe("local")
}, 30_000)

test("should build in the cloud when --include-dist is passed without a dist directory", async () => {
  const { tmpDir, runCommand, registryDb } = await getCliTestFixture({
    loggedIn: true,
  })
  const snippetFilePath = path.resolve(tmpDir, "snippet.tsx")

  fs.writeFileSync(snippetFilePath, "// Snippet content")
  fs.writeFileSync(
    path.resolve(tmpDir, "package.json"),
    JSON.stringify({ name: "@tsci/test-user.test-package", version: "1.0.0" }),
  )

  const { stdout, stderr } = await runCommand(
    `tsci push ${snippetFilePath} --include-dist`,
  )

  expect(stderr).toContain("no dist files were found")
  expect(stdout).not.toContain("skipping cloud build")
  expect(stdout).toContain("published!")

  const release = registryDb.packageReleases.find(
    (release) => release.version === "1.0.0",
  )!
  expect(release.ready_to_build).toBe(true)
  expect(
    registryDb.getPackageBuildsByReleaseId(release.package_release_id),
  ).toHaveLength(0)
}, 30_000)

test("push --include-dist adds a missing 3D thumbnail", async () => {
  const { tmpDir, runCommand, registryDb } = await getCliTestFixture({
    loggedIn: true,
  })
  fs.writeFileSync(
    path.join(tmpDir, "package.json"),
    JSON.stringify({ name: "@tsci/test-user.test-package", version: "1.0.0" }),
  )
  fs.writeFileSync(
    path.join(tmpDir, "demo.circuit.tsx"),
    `export default () => (
      <board width="10mm" height="10mm">
        <resistor name="R1" resistance="1k" footprint="0402" />
      </board>
    )`,
  )
  fs.writeFileSync(
    path.join(tmpDir, "tscircuit.config.json"),
    JSON.stringify({ previewComponentPath: "./demo.circuit.tsx" }),
  )

  await runCommand("tsci build demo.circuit.tsx --pcb-svgs")
  const thumbnail = "dist/demo/3d.png"
  expect(fs.existsSync(path.join(tmpDir, thumbnail))).toBe(false)

  // A second output must not override the configured preview component.
  fs.mkdirSync(path.join(tmpDir, "dist/index"))
  fs.writeFileSync(path.join(tmpDir, "dist/index/circuit.json"), "[]")
  const { exitCode } = await runCommand("tsci push --include-dist")
  expect(exitCode).toBe(0)
  const paths = registryDb.packageFiles.map((file) => file.file_path)
  expect(paths).toContain(thumbnail)
  expect(paths).not.toContain("dist/index/3d.png")
  expect(fs.existsSync(path.join(tmpDir, thumbnail))).toBe(false)
}, 60_000)

test("push preserves supplied and excluded thumbnails", async () => {
  const circuit = {
    file_path: "dist/index/circuit.json",
    content_text: "invalid JSON should never be parsed",
  }
  const png = { file_path: "dist/index/3d.png" }
  expect(await getMissing3dPreview([circuit, png], null)).toBeUndefined()
  expect(
    await getMissing3dPreview([circuit], { ignoredFiles: ["dist/**/*.png"] }),
  ).toBeUndefined()
  expect(
    await getMissing3dPreview([circuit], { build: { previewImages: false } }),
  ).toBeUndefined()
})
