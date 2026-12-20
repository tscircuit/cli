import { afterEach, describe, expect, test } from "bun:test"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { getLocalFileDependencies } from "lib/dependency-analysis/getLocalFileDependencies"
import { resolveNodeModuleImport } from "lib/dependency-analysis/getNodeModuleDependencies"
import { abbreviateStringifyObject } from "lib/utils/abbreviate-stringify-object"
import { getUnscopedPackageName } from "lib/utils/get-unscoped-package-name"

const tempDirs: string[] = []

const makeTempDir = (prefix: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
})

describe("getLocalFileDependencies", () => {
  test("resolves directory imports to their index file instead of returning the directory path", () => {
    const dir = makeTempDir("tsci-local-deps-")
    const componentsDir = path.join(dir, "components")
    fs.mkdirSync(componentsDir, { recursive: true })

    const indexFile = path.join(componentsDir, "index.tsx")
    fs.writeFileSync(indexFile, "export const Foo = () => null\n")

    const entryFile = path.join(dir, "board.tsx")
    fs.writeFileSync(entryFile, 'import { Foo } from "./components"\n')

    const deps = getLocalFileDependencies(entryFile)
    expect(deps).toEqual([indexFile])
  })
})

describe("resolveNodeModuleImport", () => {
  test("resolves package.json string and top-level conditional exports", () => {
    const projectDir = makeTempDir("tsci-nm-exports-")

    const stringExportsDir = path.join(
      projectDir,
      "node_modules",
      "pkg-string-export",
    )
    fs.mkdirSync(path.join(stringExportsDir, "custom"), { recursive: true })
    const stringEntry = path.join(stringExportsDir, "custom", "entry.mjs")
    fs.writeFileSync(stringEntry, "export const a = 1\n")
    fs.writeFileSync(
      path.join(stringExportsDir, "package.json"),
      JSON.stringify({
        name: "pkg-string-export",
        exports: "./custom/entry.mjs",
      }),
    )

    const rootDotStringDir = path.join(
      projectDir,
      "node_modules",
      "pkg-dot-string",
    )
    fs.mkdirSync(path.join(rootDotStringDir, "custom"), { recursive: true })
    const dotEntry = path.join(rootDotStringDir, "custom", "dot.mjs")
    fs.writeFileSync(dotEntry, "export const b = 2\n")
    fs.writeFileSync(
      path.join(rootDotStringDir, "package.json"),
      JSON.stringify({
        name: "pkg-dot-string",
        exports: { ".": "./custom/dot.mjs" },
      }),
    )

    const topCondDir = path.join(projectDir, "node_modules", "pkg-top-cond")
    fs.mkdirSync(path.join(topCondDir, "custom"), { recursive: true })
    const condEntry = path.join(topCondDir, "custom", "cond.mjs")
    fs.writeFileSync(condEntry, "export const c = 3\n")
    fs.writeFileSync(
      path.join(topCondDir, "package.json"),
      JSON.stringify({
        name: "pkg-top-cond",
        exports: { import: "./custom/cond.mjs" },
      }),
    )

    expect(
      resolveNodeModuleImport({
        importPath: "pkg-string-export",
        projectDir,
      }),
    ).toEqual([stringEntry])

    expect(
      resolveNodeModuleImport({
        importPath: "pkg-dot-string",
        projectDir,
      }),
    ).toEqual([dotEntry])

    expect(
      resolveNodeModuleImport({
        importPath: "pkg-top-cond",
        projectDir,
      }),
    ).toEqual([condEntry])
  })

  test("handles relative projectDir and avoids sibling prefix collision during upward node_modules walk", () => {
    const parent = makeTempDir("tsci-nm-walk-")
    const projectDir = path.join(parent, "app")
    const nestedPkgDir = path.join(projectDir, "packages", "sub")
    const nestedModDir = path.join(nestedPkgDir, "node_modules", "nested-dep")
    fs.mkdirSync(nestedModDir, { recursive: true })
    const nestedEntry = path.join(nestedModDir, "index.js")
    fs.writeFileSync(nestedEntry, "module.exports = {}\n")
    fs.writeFileSync(
      path.join(nestedModDir, "package.json"),
      JSON.stringify({ name: "nested-dep", main: "./index.js" }),
    )

    const relativeProjectDir = path.relative(process.cwd(), projectDir)
    const nestedSourceFile = path.join(nestedPkgDir, "src", "index.ts")
    fs.mkdirSync(path.dirname(nestedSourceFile), { recursive: true })
    fs.writeFileSync(nestedSourceFile, "")

    expect(
      resolveNodeModuleImport({
        importPath: "nested-dep",
        projectDir: relativeProjectDir,
        searchFromDir: nestedSourceFile,
      }),
    ).toEqual([nestedEntry])

    // Sibling directory sharing the projectDir string prefix must NOT be walked
    const siblingDir = path.join(parent, "app-sibling")
    const siblingModDir = path.join(siblingDir, "node_modules", "sibling-only")
    fs.mkdirSync(siblingModDir, { recursive: true })
    fs.writeFileSync(
      path.join(siblingModDir, "index.js"),
      "module.exports = {}\n",
    )
    fs.writeFileSync(
      path.join(siblingModDir, "package.json"),
      JSON.stringify({ name: "sibling-only", main: "./index.js" }),
    )
    const siblingSourceFile = path.join(siblingDir, "src", "index.ts")
    fs.mkdirSync(path.dirname(siblingSourceFile), { recursive: true })
    fs.writeFileSync(siblingSourceFile, "")

    expect(
      resolveNodeModuleImport({
        importPath: "sibling-only",
        projectDir,
        searchFromDir: siblingSourceFile,
      }),
    ).toEqual([])
  })

  test("does not construct @scope/undefined for malformed scoped imports", () => {
    const projectDir = makeTempDir("tsci-nm-scope-")
    const badDir = path.join(projectDir, "node_modules", "@scope", "undefined")
    fs.mkdirSync(badDir, { recursive: true })
    fs.writeFileSync(path.join(badDir, "index.js"), "module.exports = {}\n")

    expect(
      resolveNodeModuleImport({
        importPath: "@scope",
        projectDir,
      }),
    ).toEqual([])
  })
})

describe("abbreviateStringifyObject", () => {
  test("preserves arrays, avoids double-stringifying nested objects, and handles circular references", () => {
    const longStr = "x".repeat(150)
    const input: Record<string, unknown> = {
      nested: { label: longStr },
      items: ["short", longStr],
    }
    input.self = input

    const result = abbreviateStringifyObject(input)
    expect(typeof result).toBe("string")

    const parsed = JSON.parse(result as string)
    expect(parsed.nested).toEqual({ label: "x".repeat(100) })
    expect(parsed.items).toEqual(["short", "x".repeat(100)])
    expect(parsed.self).toBe("[Circular]")
  })
})

describe("getUnscopedPackageName", () => {
  test("preserves dots in non-@tsci scoped package names while stripping @tsci author prefixes", () => {
    expect(getUnscopedPackageName("@tsci/seveibar.usb-c-flashlight")).toBe(
      "usb-c-flashlight",
    )
    expect(getUnscopedPackageName("@tsci/seveibar.my.board")).toBe("my.board")
    expect(getUnscopedPackageName("@author/my.package")).toBe("my.package")
    expect(getUnscopedPackageName("@author/package-name")).toBe("package-name")
    expect(getUnscopedPackageName("plain-package")).toBe("plain-package")
  })
})
