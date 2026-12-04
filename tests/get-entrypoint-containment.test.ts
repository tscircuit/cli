import { expect, test } from "bun:test"
import * as fs from "node:fs/promises"
import * as path from "node:path"
import { getEntrypoint } from "../lib/shared/get-entrypoint"
import { getCliTestFixture } from "./fixtures/get-cli-test-fixture"

test("getEntrypoint rejects sibling directory prefix-collision path traversal", async () => {
  const { tmpDir } = await getCliTestFixture()
  const siblingDir = `${tmpDir}-outside`
  const outsideFile = path.join(siblingDir, "secret.tsx")

  await fs.mkdir(siblingDir, { recursive: true })
  await fs.writeFile(
    outsideFile,
    'export default () => <board width="10mm" height="10mm" />',
  )

  try {
    let onErrorCalled = false
    const relativeTraversal = path.relative(tmpDir, outsideFile)
    const entrypoint = await getEntrypoint({
      projectDir: tmpDir,
      filePath: relativeTraversal,
      onError: () => {
        onErrorCalled = true
      },
    })

    expect(entrypoint).toBeNull()
    expect(onErrorCalled).toBeTrue()

    // Same containment check must reject sibling-prefix traversal via config.
    await fs.writeFile(
      path.join(tmpDir, "tscircuit.config.json"),
      JSON.stringify({ mainEntrypoint: relativeTraversal }),
    )
    const configEntrypoint = await getEntrypoint({
      projectDir: tmpDir,
      onError: () => {},
    })
    expect(configEntrypoint).toBeNull()
  } finally {
    await fs.rm(siblingDir, { recursive: true, force: true })
  }
})

test("getEntrypoint allows valid in-project filenames and directories containing double dots", async () => {
  const { tmpDir } = await getCliTestFixture()
  const nestedDir = path.join(tmpDir, "rev1..rev2")
  const boardFile = path.join(nestedDir, "index.tsx")
  const namedFile = path.join(tmpDir, "board..v2.tsx")

  await fs.mkdir(nestedDir, { recursive: true })
  await fs.writeFile(
    boardFile,
    'export default () => <board width="10mm" height="10mm" />',
  )
  await fs.writeFile(
    namedFile,
    'export default () => <board width="10mm" height="10mm" />',
  )

  const explicitEntrypoint = await getEntrypoint({
    projectDir: tmpDir,
    filePath: "board..v2.tsx",
  })
  expect(explicitEntrypoint).toBe(namedFile)

  const detectedEntrypoint = await getEntrypoint({
    projectDir: tmpDir,
  })
  expect(detectedEntrypoint).toBe(boardFile)
})

test("getEntrypoint rejects directories passed as filePath or matching common entrypoint names", async () => {
  const { tmpDir } = await getCliTestFixture()
  await fs.mkdir(path.join(tmpDir, "src"), { recursive: true })
  await fs.mkdir(path.join(tmpDir, "index.tsx"), { recursive: true })
  await fs.writeFile(
    path.join(tmpDir, "src", "index.tsx"),
    'export default () => <board width="10mm" height="10mm" />',
  )

  let onErrorCalled = false
  const dirEntrypoint = await getEntrypoint({
    projectDir: tmpDir,
    filePath: "src",
    onError: () => {
      onErrorCalled = true
    },
  })
  expect(dirEntrypoint).toBeNull()
  expect(onErrorCalled).toBeTrue()

  // Common-location detection should skip a directory named index.tsx and pick src/index.tsx.
  const detected = await getEntrypoint({
    projectDir: tmpDir,
  })
  expect(detected).toBe(path.join(tmpDir, "src", "index.tsx"))
})
