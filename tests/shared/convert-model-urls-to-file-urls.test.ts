import { expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { convertModelUrlsToFileUrls } from "cli/build/convert-model-urls-to-file-urls"

test("convertModelUrlsToFileUrls resolves dot and bare relative paths from baseDirs when cwd differs", () => {
  const originalCwd = process.cwd()
  const tmpRoot = mkdtempSync(path.join(os.tmpdir(), "tsci-model-urls-"))
  const callerCwd = path.join(tmpRoot, "caller")
  const boardDir = path.join(tmpRoot, "boards", "sub")
  mkdirSync(callerCwd, { recursive: true })
  mkdirSync(path.join(boardDir, "libraries"), { recursive: true })
  mkdirSync(path.join(boardDir, "assets"), { recursive: true })
  mkdirSync(path.join(boardDir, "cad"), { recursive: true })

  const glbFile = path.join(boardDir, "libraries", "chip.glb")
  const stepFile = path.join(boardDir, "assets", "chip.step")
  const wrlFile = path.join(boardDir, "cad", "part.wrl")
  writeFileSync(glbFile, "glb")
  writeFileSync(stepFile, "step")
  writeFileSync(wrlFile, "wrl")

  try {
    process.chdir(callerCwd)
    const result = convertModelUrlsToFileUrls(
      [
        {
          type: "cad_component",
          model_glb_url: "./libraries/chip.glb",
          model_step_url: "assets/chip.step",
          model_wrl_url: "./cad/part.wrl",
        },
      ],
      { baseDirs: [boardDir] },
    )

    expect(result[0].model_glb_url).toBe(pathToFileURL(glbFile).href)
    expect(result[0].model_step_url).toBe(pathToFileURL(stepFile).href)
    expect(result[0].model_wrl_url).toBe(pathToFileURL(wrlFile).href)
  } finally {
    process.chdir(originalCwd)
    rmSync(tmpRoot, { recursive: true, force: true })
  }
})

test("convertModelUrlsToFileUrls falls back to cwd for linked assets and preserves unresolved package paths", () => {
  const originalCwd = process.cwd()
  const tmpRoot = mkdtempSync(path.join(os.tmpdir(), "tsci-model-urls-cwd-"))
  const consumerDir = path.join(tmpRoot, "consumer")
  const linkedAssetDir = path.join(tmpRoot, "aliased-glb-lib", "dist", "assets")
  mkdirSync(consumerDir, { recursive: true })
  mkdirSync(linkedAssetDir, { recursive: true })

  const linkedGlb = path.join(linkedAssetDir, "chip.glb")
  writeFileSync(linkedGlb, "glb")

  try {
    process.chdir(tmpRoot)
    const result = convertModelUrlsToFileUrls(
      [
        {
          type: "cad_component",
          model_glb_url: "./aliased-glb-lib/dist/assets/chip.glb",
          model_stl_url: "./missing.stl",
          model_obj_url: "node_modules/@tsci/user.pkg/chip.obj",
        },
      ],
      { baseDirs: [consumerDir] },
    )

    expect(result[0].model_glb_url).toBe(pathToFileURL(linkedGlb).href)
    expect(result[0].model_stl_url).toBe(
      pathToFileURL(path.resolve(consumerDir, "./missing.stl")).href,
    )
    expect(result[0].model_obj_url).toBe("node_modules/@tsci/user.pkg/chip.obj")
  } finally {
    process.chdir(originalCwd)
    rmSync(tmpRoot, { recursive: true, force: true })
  }
})

test("convertModelUrlsToFileUrls normalizes Windows forward-slash and backslash paths and skips URL schemes", () => {
  const result = convertModelUrlsToFileUrls([
    {
      type: "cad_component",
      model_glb_url: "C:/models/chip.glb",
      glb_model_url: "C:\\models\\chip.glb",
      model_gltf_url: "https://example.com/chip.gltf",
      step_model_url: "file:///tmp/chip.step",
    },
  ])

  expect(result[0].model_glb_url).toBe("file:///C:/models/chip.glb")
  expect(result[0].glb_model_url).toBe("file:///C:/models/chip.glb")
  expect(result[0].model_gltf_url).toBe("https://example.com/chip.gltf")
  expect(result[0].step_model_url).toBe("file:///tmp/chip.step")
})
