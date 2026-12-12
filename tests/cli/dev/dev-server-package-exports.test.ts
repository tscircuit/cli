import { expect, test } from "bun:test"
import { DevServer } from "cli/dev/DevServer"
import getPort from "get-port"
import {
  getAllNodeModuleFilePaths,
  resolveNodeModuleImport,
} from "lib/dependency-analysis/getNodeModuleDependencies"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("resolveNodeModuleImport resolves string, root-string, and top-level conditional exports", async () => {
  const fixture = await getCliTestFixture()
  const projectDir = fixture.tmpDir

  const stringPkgDir = join(projectDir, "node_modules", "string-exports-pkg")
  await mkdir(join(stringPkgDir, "dist"), { recursive: true })
  await writeFile(
    join(stringPkgDir, "package.json"),
    JSON.stringify({
      name: "string-exports-pkg",
      version: "1.0.0",
      exports: "./dist/entry.mjs",
    }),
  )
  await writeFile(join(stringPkgDir, "dist", "entry.mjs"), "export const a = 1")

  const rootStringPkgDir = join(projectDir, "node_modules", "root-string-pkg")
  await mkdir(join(rootStringPkgDir, "dist"), { recursive: true })
  await writeFile(
    join(rootStringPkgDir, "package.json"),
    JSON.stringify({
      name: "root-string-pkg",
      version: "1.0.0",
      exports: {
        ".": "./dist/root.mjs",
      },
    }),
  )
  await writeFile(
    join(rootStringPkgDir, "dist", "root.mjs"),
    "export const b = 2",
  )

  const topLevelCondPkgDir = join(
    projectDir,
    "node_modules",
    "top-level-cond-pkg",
  )
  await mkdir(join(topLevelCondPkgDir, "dist"), { recursive: true })
  await writeFile(
    join(topLevelCondPkgDir, "package.json"),
    JSON.stringify({
      name: "top-level-cond-pkg",
      version: "1.0.0",
      exports: {
        browser: {
          import: "./dist/browser.mjs",
        },
        require: "./dist/entry.cjs",
      },
    }),
  )
  await writeFile(
    join(topLevelCondPkgDir, "dist", "browser.mjs"),
    "export const c = 3",
  )
  await writeFile(
    join(topLevelCondPkgDir, "dist", "entry.cjs"),
    "module.exports = { c: 3 }",
  )

  expect(
    resolveNodeModuleImport({
      importPath: "string-exports-pkg",
      projectDir,
    }),
  ).toEqual([join(stringPkgDir, "dist", "entry.mjs")])

  expect(
    resolveNodeModuleImport({
      importPath: "root-string-pkg",
      projectDir,
    }),
  ).toEqual([join(rootStringPkgDir, "dist", "root.mjs")])

  expect(
    resolveNodeModuleImport({
      importPath: "top-level-cond-pkg",
      projectDir,
    }),
  ).toEqual([
    join(topLevelCondPkgDir, "dist", "browser.mjs"),
    join(topLevelCondPkgDir, "dist", "entry.cjs"),
  ])
})

test("resolveNodeModuleImport respects blocked null subpath exports and ignores escaping targets", async () => {
  const fixture = await getCliTestFixture()
  const projectDir = fixture.tmpDir

  await writeFile(join(projectDir, "secret.js"), "export const secret = true")

  const pkgDir = join(projectDir, "node_modules", "guarded-pkg")
  await mkdir(join(pkgDir, "internal"), { recursive: true })
  await writeFile(
    join(pkgDir, "package.json"),
    JSON.stringify({
      name: "guarded-pkg",
      version: "1.0.0",
      exports: {
        "./internal/*": null,
        "./escape": "../../secret.js",
      },
    }),
  )
  await writeFile(
    join(pkgDir, "internal", "private.js"),
    "export const hidden = true",
  )

  expect(
    resolveNodeModuleImport({
      importPath: "guarded-pkg/internal/private.js",
      projectDir,
    }),
  ).toEqual([])

  expect(
    resolveNodeModuleImport({
      importPath: "guarded-pkg/escape",
      projectDir,
    }),
  ).toEqual([])
})

test("DevServer uploads subpath and wildcard exports packages along with transitive dependencies", async () => {
  const fixture = await getCliTestFixture()
  const projectDir = fixture.tmpDir

  await writeFile(
    join(projectDir, "index.tsx"),
    `
import { makeHelper } from "subpath-exports-pkg/helpers"
import { partValue } from "subpath-exports-pkg/parts/resistor"

export const MyCircuit = () => {
  void makeHelper()
  void partValue
  return (
    <board width="10mm" height="10mm">
      <resistor name="R1" resistance="10k" />
    </board>
  )
}
`,
  )

  await writeFile(
    join(projectDir, "package.json"),
    JSON.stringify({
      name: "test-subpath-project",
      version: "1.0.0",
      dependencies: {
        "subpath-exports-pkg": "1.0.0",
      },
    }),
  )

  // Subpath-only package (no main, no module, no root "." export)
  const pkgDir = join(projectDir, "node_modules", "subpath-exports-pkg")
  await mkdir(join(pkgDir, "dist", "parts"), { recursive: true })
  await writeFile(
    join(pkgDir, "package.json"),
    JSON.stringify({
      name: "subpath-exports-pkg",
      version: "1.0.0",
      exports: {
        "./helpers": {
          import: {
            types: "./dist/helpers.d.ts",
            default: "./dist/helpers.mjs",
          },
        },
        "./parts/*": "./dist/parts/*.mjs",
      },
    }),
  )
  await writeFile(
    join(pkgDir, "dist", "helpers.mjs"),
    `import { nestedValue } from "subpath-transitive-dep"\nexport const makeHelper = () => nestedValue`,
  )
  await writeFile(
    join(pkgDir, "dist", "parts", "resistor.mjs"),
    `export const partValue = "10k"`,
  )

  // Transitive dependency imported ONLY from the subpath export target
  const depDir = join(projectDir, "node_modules", "subpath-transitive-dep")
  await mkdir(join(depDir, "dist"), { recursive: true })
  await writeFile(
    join(depDir, "package.json"),
    JSON.stringify({
      name: "subpath-transitive-dep",
      version: "1.0.0",
      exports: "./dist/entry.mjs",
    }),
  )
  await writeFile(
    join(depDir, "dist", "entry.mjs"),
    `export const nestedValue = 42`,
  )

  const devServerPort = await getPort()
  const devServer = new DevServer({
    port: devServerPort,
    componentFilePath: join(projectDir, "index.tsx"),
    projectDir,
  })

  try {
    await devServer.start()

    const { file_list } = (await devServer.fsKy
      .get("api/files/list")
      .json()) as { file_list: Array<{ file_path: string }> }

    const filePaths = file_list.map((f) => f.file_path)

    expect(filePaths).toContain(
      "node_modules/subpath-exports-pkg/dist/helpers.mjs",
    )
    expect(filePaths).toContain(
      "node_modules/subpath-exports-pkg/dist/parts/resistor.mjs",
    )
    expect(filePaths).toContain(
      "node_modules/subpath-transitive-dep/dist/entry.mjs",
    )
  } finally {
    await devServer.stop()
  }
}, 30_000)

test("getAllNodeModuleFilePaths follows relative CommonJS require() and dynamic import() for transitive deps", async () => {
  const fixture = await getCliTestFixture()
  const projectDir = fixture.tmpDir

  const entryPath = join(projectDir, "index.tsx")
  await writeFile(
    entryPath,
    `
import { runCjs } from "cjs-parent-pkg"
export default () => {
  void runCjs()
  return <board width="10mm" height="10mm" />
}
`,
  )

  await writeFile(
    join(projectDir, "package.json"),
    JSON.stringify({
      name: "test-cjs-local-deps",
      version: "1.0.0",
      dependencies: {
        "cjs-parent-pkg": "1.0.0",
      },
    }),
  )

  const parentDir = join(projectDir, "node_modules", "cjs-parent-pkg")
  await mkdir(join(parentDir, "dist"), { recursive: true })
  await writeFile(
    join(parentDir, "package.json"),
    JSON.stringify({
      name: "cjs-parent-pkg",
      version: "1.0.0",
      main: "./dist/entry.cjs",
    }),
  )
  await writeFile(
    join(parentDir, "dist", "entry.cjs"),
    `const helper = require("./helper")\nexports.runCjs = async () => {\n  const lazy = await import("./lazy.mjs")\n  return [helper.value, lazy.value]\n}`,
  )
  await writeFile(
    join(parentDir, "dist", "helper.cjs"),
    `const leafA = require("cjs-leaf-a")\nexports.value = leafA.a`,
  )
  await writeFile(
    join(parentDir, "dist", "lazy.mjs"),
    `import { b } from "cjs-leaf-b"\nexport const value = b`,
  )

  const leafADir = join(projectDir, "node_modules", "cjs-leaf-a")
  await mkdir(leafADir, { recursive: true })
  await writeFile(
    join(leafADir, "package.json"),
    JSON.stringify({
      name: "cjs-leaf-a",
      version: "1.0.0",
      exports: { ".": "./leaf-a.cjs" },
    }),
  )
  await writeFile(join(leafADir, "leaf-a.cjs"), "exports.a = 'A'")

  const leafBDir = join(projectDir, "node_modules", "cjs-leaf-b")
  await mkdir(leafBDir, { recursive: true })
  await writeFile(
    join(leafBDir, "package.json"),
    JSON.stringify({
      name: "cjs-leaf-b",
      version: "1.0.0",
      exports: "./leaf-b.mjs",
    }),
  )
  await writeFile(join(leafBDir, "leaf-b.mjs"), "export const b = 'B'")

  const uploadedFiles = getAllNodeModuleFilePaths(entryPath, projectDir)

  expect(uploadedFiles).toContain(join(parentDir, "dist", "entry.cjs"))
  expect(uploadedFiles).toContain(join(leafADir, "leaf-a.cjs"))
  expect(uploadedFiles).toContain(join(leafBDir, "leaf-b.mjs"))
})
