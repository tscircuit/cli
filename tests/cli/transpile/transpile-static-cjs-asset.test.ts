import { expect, test } from "bun:test"
import { mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("transpile keeps static model default imports as paths in CommonJS", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const entry = path.join(tmpDir, "index.ts")
  const modelBytes = Buffer.from([0x67, 0x6c, 0x54, 0x46, 1, 0, 0, 0])
  const externalPackage = path.join(tmpDir, "node_modules", "external-default")
  const externalValue = {
    default: "nested property",
    label: "external package",
  }

  await mkdir(externalPackage, { recursive: true })
  await Promise.all([
    writeFile(
      entry,
      `import model from "./chip.glb"
import external from "external-default"
export const modelUrl = model
export const control = external
`,
    ),
    writeFile(path.join(tmpDir, "package.json"), '{"type":"module"}'),
    writeFile(
      path.join(tmpDir, "assets.d.ts"),
      'declare module "*.glb" { const url: string; export default url }\n',
    ),
    writeFile(path.join(tmpDir, "chip.glb"), modelBytes),
    writeFile(
      path.join(externalPackage, "package.json"),
      '{"name":"external-default","main":"index.cjs"}',
    ),
    writeFile(
      path.join(externalPackage, "index.cjs"),
      `module.exports = ${JSON.stringify(externalValue)}\n`,
    ),
  ])

  const { exitCode } = await runCommand("tsci transpile index.ts")
  expect(exitCode).toBe(0)

  const projectDir = await realpath(tmpDir)
  const assetsDir = path.join(projectDir, "dist", "assets")
  const files = await readdir(assetsDir)
  expect(files).toHaveLength(1)
  const modelPath = path.join(assetsDir, files[0])
  expect(await readFile(modelPath)).toEqual(modelBytes)

  const cliLoader = path.resolve("lib/shared/register-static-asset-loaders.ts")
  const loaders = [
    `Bun.plugin({
      name: "namespace-asset-loader",
      setup(build) {
        build.onLoad({ filter: /\\.glb$/ }, ({ path }) => ({
          loader: "object",
          exports: { default: path },
        }))
      },
    })`,
    `const { registerStaticAssetLoaders } = await import(${JSON.stringify(cliLoader)})
    registerStaticAssetLoaders()`,
  ]

  for (const loader of loaders) {
    const result = Bun.spawnSync(
      [
        process.execPath,
        "-e",
        `import { resolve } from "node:path"
${loader}
const normalize = (value) => typeof value === "string" ? resolve(value) : value
const cjs = require("./dist/index.cjs")
const esm = await import("./dist/index.js")
console.log(JSON.stringify({
  paths: [normalize(cjs.modelUrl), normalize(esm.modelUrl)],
  controls: [cjs.control, esm.control],
}))`,
      ],
      { cwd: projectDir, stderr: "pipe" },
    )
    expect(result.stderr.toString()).toBe("")
    expect(result.exitCode).toBe(0)
    expect(JSON.parse(result.stdout.toString())).toEqual({
      paths: [modelPath, modelPath],
      controls: [externalValue, externalValue],
    })
  }
}, 60_000)
