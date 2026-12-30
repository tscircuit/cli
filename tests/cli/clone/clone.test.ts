import { expect, test } from "bun:test"
import { join, resolve } from "node:path"
import {
  readdirSync,
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("clone command fetches and creates package files correctly", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const { stdout } = await runCommand("tsci clone testuser/my-test-board")

  const projectDir = join(tmpDir, "my-test-board")
  const dirFiles = readdirSync(projectDir).sort()

  expect(dirFiles).toMatchInlineSnapshot(`
    [
      ".gitignore",
      ".npmrc",
      "README.md",
      "bun.lock",
      "dist",
      "index.tsx",
      "node_modules",
      "package.json",
      "tsconfig.json",
    ]
  `)

  const packageJson = JSON.parse(
    readFileSync(join(projectDir, "package.json"), "utf-8"),
  )
  expect(packageJson.scripts.dev).toBe("tsci dev")
  expect(packageJson.scripts.start).toBe("tsci dev")
}, 10_000)

test("clone command handles invalid package path", async () => {
  const { runCommand } = await getCliTestFixture()

  const { stderr } = await runCommand("tsci clone invalid-path")
  expect(stderr).toContain("Invalid package path")
})

test("clone rejects an invalid file list before creating the project", async () => {
  const { tmpDir, runCommand, registryDb } = await getCliTestFixture()
  const pkg = registryDb.packages.find(
    (p) => p.name === "testuser/my-test-board",
  )!
  registryDb.addPackageFile({
    package_release_id: pkg.latest_package_release_id!,
    file_path: "assets/../board.tsx",
    content_text: "fixture",
    is_text: true,
    created_at: new Date().toISOString(),
  })

  const { exitCode, stderr } = await runCommand(
    "tsci clone testuser/my-test-board",
  )
  expect(exitCode).toBe(1)
  expect(stderr).toContain("Unsafe package file path")
  expect(existsSync(join(tmpDir, "my-test-board"))).toBe(false)
})

test("clone checks all merge destinations before overwriting existing files", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture({
    preload: resolve("tests/fixtures/clone-merge-preload.ts"),
  })
  const project = join(tmpDir, "my-test-board")
  const assets = join(project, "assets")
  mkdirSync(assets, { recursive: true })
  const entry = join(project, "index.tsx")
  writeFileSync(entry, "local version")
  writeFileSync(
    join(project, "package.json"),
    '{"name":"local-board","private":true}',
  )
  const dist = join(project, "dist")
  symlinkSync(assets, dist, "junction")

  const rejected = await runCommand("tsci clone testuser/my-test-board")
  expect(rejected.exitCode).toBe(1)
  expect(rejected.stderr).toContain("Unsafe clone destination")
  expect(readFileSync(entry, "utf8")).toBe("local version")
  expect(readdirSync(assets)).toEqual([])

  unlinkSync(dist)
  const merged = await runCommand("tsci clone testuser/my-test-board")
  expect(merged.exitCode).toBe(0)
  expect(merged.stdout).toContain("Successfully cloned")
  expect(readFileSync(entry, "utf8")).toContain("A555Timer")
  expect(
    JSON.parse(readFileSync(join(dist, "circuit.json"), "utf8")),
  ).toBeArray()
}, 30_000)

test("clone command handles API errors gracefully", async () => {
  const { runCommand } = await getCliTestFixture()

  const { stderr } = await runCommand("tsci clone author/non-exisent-snippet")
  expect(stderr).toContain("not found")
})

test("clone command rejects invalid URL formats", async () => {
  const { runCommand } = await getCliTestFixture()

  const testCases = [
    "https://google.com/user/board",
    "https://tscircuit.com/",
    "https://tscircuit.com/user",
    "https://tscircuit.com/user/",
    "http://tscircuit.com/user/board",
    "https://tscircuit.com/user/..",
  ]

  for (const url of testCases) {
    const { stderr } = await runCommand(`tsci clone ${url}`)
    expect(stderr).toContain("Invalid package path")
  }
}, 20_000)

test("clone command accepts all valid formats", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()

  const testCases = [
    "testuser/my-test-board",
    "testuser.my-test-board",
    "@tsci/testuser.my-test-board",
    "https://tscircuit.com/testuser/my-test-board",
  ]

  for (const format of testCases) {
    const { stdout } = await runCommand(`tsci clone ${format}`)
    const projectDir = join(tmpDir, "my-test-board")
    const dirFiles = readdirSync(projectDir)

    expect(dirFiles).toContainValues(["package.json"])
    expect(stdout).not.toContain("not found")
  }
}, 20_000)

test("clone command with --include-author flag creates correct directory", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const { stdout } = await runCommand(
    "tsci clone --include-author testuser/my-test-board",
  )

  const projectDir = join(tmpDir, "testuser.my-test-board")
  const dirExists = existsSync(projectDir)
  const dirFiles = readdirSync(projectDir)

  expect(dirExists).toBe(true)
  expect(stdout).toContain("Successfully cloned")
  expect(dirFiles).toContainValues(["package.json"]) // Basic check
}, 10_000)

test("clone command with -a flag creates correct directory", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const { stdout } = await runCommand("tsci clone -a testuser/my-test-board")

  const projectDir = join(tmpDir, "testuser.my-test-board")
  const dirExists = existsSync(projectDir)
  const dirFiles = readdirSync(projectDir)

  expect(dirExists).toBe(true)
  expect(stdout).toContain("Successfully cloned")
  expect(dirFiles).toContainValues(["package.json"]) // Basic check
}, 10_000)
