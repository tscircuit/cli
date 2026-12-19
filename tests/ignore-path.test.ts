import { expect, test } from "bun:test"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { getPackageFilePaths } from "lib/dev/get-package-file-paths"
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

test("ignores exact files, relative paths, leading ./, trailing /, and Windows separators", () => {
  // Exact root or nested filename without glob characters
  expect(shouldIgnorePath("secret.txt", ["secret.txt"])).toBe(true)
  expect(shouldIgnorePath("docs/secret.txt", ["secret.txt"])).toBe(true)
  expect(shouldIgnorePath("my-secret.txt", ["secret.txt"])).toBe(false)

  // Explicit relative file path without glob characters
  expect(
    shouldIgnorePath("src/draft.circuit.tsx", ["src/draft.circuit.tsx"]),
  ).toBe(true)
  expect(
    shouldIgnorePath("other/src/draft.circuit.tsx", ["src/draft.circuit.tsx"]),
  ).toBe(false)

  // Leading ./ and /
  expect(shouldIgnorePath("datasheets/spec.pdf", ["./datasheets"])).toBe(true)
  expect(shouldIgnorePath("src/draft.tsx", ["./src/draft.tsx"])).toBe(true)
  expect(shouldIgnorePath("dist/private/a.txt", ["./dist/private/"])).toBe(true)
  expect(shouldIgnorePath("build/output.js", ["./build/**"])).toBe(true)

  // Trailing slash (directory-only pattern)
  expect(shouldIgnorePath("datasheets/spec.pdf", ["datasheets/"])).toBe(true)
  expect(shouldIgnorePath("datasheets", ["datasheets/"])).toBe(false)

  // Windows path separators
  expect(shouldIgnorePath("src\\draft.tsx", ["src/draft.tsx"])).toBe(true)
  expect(shouldIgnorePath("datasheets\\spec.pdf", ["datasheets\\"])).toBe(true)

  // Blank/whitespace entries must not ignore unrelated files
  expect(shouldIgnorePath("src/index.tsx", ["", "   "])).toBe(false)
})

test("getPackageFilePaths respects exact files, relative paths, and trailing slashes in ignoredFiles", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsci-ignore-test-"))
  try {
    const files = [
      "index.circuit.tsx",
      "secret.txt",
      "docs/secret.txt",
      "docs/public.txt",
      "src/draft.circuit.tsx",
      "src/main.circuit.tsx",
      "datasheets/ic.pdf",
      "dist/private/internal.txt",
      "dist/public/bundle.js",
    ]
    for (const rel of files) {
      const full = path.join(tmpDir, rel)
      fs.mkdirSync(path.dirname(full), { recursive: true })
      fs.writeFileSync(full, "test")
    }

    const included = getPackageFilePaths(tmpDir, [
      "secret.txt",
      "./src/draft.circuit.tsx",
      "datasheets/",
      "./dist/private",
      "",
    ])
      .map((p) => path.relative(tmpDir, p).replace(/\\/g, "/"))
      .sort()

    expect(included).toEqual([
      "dist/public/bundle.js",
      "docs/public.txt",
      "index.circuit.tsx",
      "src/main.circuit.tsx",
    ])
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test("allows regular files", () => {
  expect(shouldIgnorePath("src/index.tsx")).toBe(false)
})
