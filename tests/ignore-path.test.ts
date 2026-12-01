import { expect, test } from "bun:test"
import { shouldIgnorePath } from "lib/shared/should-ignore-path"

test("ignores default directories", () => {
  expect(shouldIgnorePath("node_modules/foo.js")).toBe(true)
  expect(shouldIgnorePath(".git/config")).toBe(true)
  expect(shouldIgnorePath(".vscode/settings.json")).toBe(true)
  expect(shouldIgnorePath(".cache/file.txt")).toBe(true)
})

test("ignores custom patterns", () => {
  expect(shouldIgnorePath("build/output.js", ["build/**"])).toBe(true)
  expect(shouldIgnorePath("dist/app.js", ["**/dist/**"])).toBe(true)
})

test("allows regular files", () => {
  expect(shouldIgnorePath("src/index.tsx")).toBe(false)
})

test("allows dist inputs and dependency entrypoints on both platforms by default", () => {
  expect(shouldIgnorePath("dist")).toBe(false)
  expect(shouldIgnorePath("dist/board/circuit.json")).toBe(false)
  expect(shouldIgnorePath("dist\\board\\circuit.json")).toBe(false)
  expect(shouldIgnorePath("node_modules/local-lib/dist/index.js")).toBe(false)
  expect(shouldIgnorePath("node_modules\\local-lib\\dist\\index.js")).toBe(
    false,
  )
})
