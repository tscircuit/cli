import { expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  getAllNodeModuleFilePaths,
  resolveNodeModuleImport,
} from "../../lib/dependency-analysis/getNodeModuleDependencies"

test("resolveNodeModuleImport resolves package.json subpath exports, wildcard exports, and root condition maps", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsci-node-deps-"))
  try {
    const pkgDir = path.join(tmpDir, "node_modules", "@acme", "sim-engine")
    fs.mkdirSync(path.join(pkgDir, "dist", "adapters"), { recursive: true })
    fs.writeFileSync(
      path.join(pkgDir, "package.json"),
      JSON.stringify({
        name: "@acme/sim-engine",
        exports: {
          ".": {
            types: "./dist/index.d.ts",
            browser: { import: "./dist/browser.js" },
          },
          "./node": {
            types: "./dist/adapters/node.d.ts",
            import: "./dist/adapters/node.js",
          },
          "./plugins/*": "./dist/plugins/*.mjs",
        },
      }),
    )
    fs.writeFileSync(
      path.join(pkgDir, "dist", "browser.js"),
      "export default 1",
    )
    fs.writeFileSync(
      path.join(pkgDir, "dist", "adapters", "node.js"),
      "export const run = () => {}",
    )
    fs.mkdirSync(path.join(pkgDir, "dist", "plugins"), { recursive: true })
    fs.writeFileSync(
      path.join(pkgDir, "dist", "plugins", "spice.mjs"),
      "export const spice = true",
    )

    const rootResolved = resolveNodeModuleImport({
      importPath: "@acme/sim-engine",
      projectDir: tmpDir,
    })
    expect(rootResolved).toContain(path.join(pkgDir, "dist", "browser.js"))
    expect(rootResolved.some((file) => file.endsWith(".d.ts"))).toBe(false)

    const subpathResolved = resolveNodeModuleImport({
      importPath: "@acme/sim-engine/node",
      projectDir: tmpDir,
    })
    expect(subpathResolved[0]).toBe(
      path.join(pkgDir, "dist", "adapters", "node.js"),
    )

    const wildcardResolved = resolveNodeModuleImport({
      importPath: "@acme/sim-engine/plugins/spice",
      projectDir: tmpDir,
    })
    expect(wildcardResolved[0]).toBe(
      path.join(pkgDir, "dist", "plugins", "spice.mjs"),
    )
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test("getAllNodeModuleFilePaths collects peerDependencies and explicitly imported transitive node_modules", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsci-peer-deps-"))
  try {
    fs.writeFileSync(
      path.join(tmpDir, "package.json"),
      JSON.stringify({
        name: "my-board",
        peerDependencies: {
          "@acme/peer-part": "^1.0.0",
        },
      }),
    )

    const peerPkgDir = path.join(tmpDir, "node_modules", "@acme", "peer-part")
    fs.mkdirSync(path.join(peerPkgDir, "dist"), { recursive: true })
    fs.writeFileSync(
      path.join(peerPkgDir, "package.json"),
      JSON.stringify({
        name: "@acme/peer-part",
        exports: "./dist/index.js",
      }),
    )
    fs.writeFileSync(
      path.join(peerPkgDir, "dist", "index.js"),
      "export const PeerPart = () => null",
    )

    const transitivePkgDir = path.join(
      tmpDir,
      "node_modules",
      "@acme",
      "transitive-spice",
    )
    fs.mkdirSync(path.join(transitivePkgDir, "dist"), { recursive: true })
    fs.writeFileSync(
      path.join(transitivePkgDir, "package.json"),
      JSON.stringify({
        name: "@acme/transitive-spice",
        exports: { import: "./dist/engine.js" },
      }),
    )
    fs.writeFileSync(
      path.join(transitivePkgDir, "dist", "engine.js"),
      "export default function createEngine() {}",
    )

    const configPath = path.join(tmpDir, "tscircuit.config.ts")
    fs.writeFileSync(
      configPath,
      `import createEngine from "@acme/transitive-spice"\nexport default { platformConfig: {} }\n`,
    )

    const files = getAllNodeModuleFilePaths(configPath, tmpDir)
    expect(files).toContain(path.join(peerPkgDir, "dist", "index.js"))
    expect(files).toContain(path.join(transitivePkgDir, "dist", "engine.js"))
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
