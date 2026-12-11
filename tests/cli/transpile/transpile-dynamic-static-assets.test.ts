import { expect, test } from "bun:test"
import { readFile, realpath, writeFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("transpile copies statically and dynamically imported model assets", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const entryPath = path.join(tmpDir, "index.ts")
  const staticGlb = Buffer.from([0x67, 0x6c, 0x54, 0x46, 1, 0, 0, 0])
  const dynamicGlb = Buffer.from([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0])

  await Promise.all([
    writeFile(
      entryPath,
      `import staticModelUrl from "./static.glb"

export const staticModel = staticModelUrl
export const loadModel = async () => (await import("./lazy.glb")).default
export const loadExternalModel = () => import("https://example.com/model.glb")
`,
    ),
    writeFile(
      path.join(tmpDir, "assets.d.ts"),
      'declare module "*.glb" { const url: string; export default url }\n',
    ),
    writeFile(path.join(tmpDir, "package.json"), '{"type":"module"}'),
    writeFile(path.join(tmpDir, "static.glb"), staticGlb),
    writeFile(path.join(tmpDir, "lazy.glb"), dynamicGlb),
  ])

  const { exitCode } = await runCommand("tsci transpile index.ts")
  expect(exitCode).toBe(0)

  const distDir = path.join(tmpDir, "dist")
  const assetsDir = await realpath(path.join(distDir, "assets"))
  const esmModuleUrl = pathToFileURL(path.join(distDir, "index.js")).href
  const { staticModel } = await import(esmModuleUrl)
  expect(path.dirname(staticModel)).toBe(assetsDir)
  expect(await readFile(staticModel)).toEqual(staticGlb)

  for (const output of ["index.js", "index.cjs"]) {
    const outputPath = path.join(distDir, output)
    expect(await readFile(outputPath, "utf-8")).toContain(
      "https://example.com/model.glb",
    )
    const moduleUrl = pathToFileURL(outputPath).href
    const { loadModel } = await import(moduleUrl)
    const dynamicModel = await loadModel()
    expect(path.dirname(dynamicModel)).toBe(assetsDir)
    expect(await readFile(dynamicModel)).toEqual(dynamicGlb)
  }
}, 60_000)
