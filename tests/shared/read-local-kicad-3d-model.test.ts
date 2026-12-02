import { expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { readLocalKicad3dModel } from "lib/shared/read-local-kicad-3d-model"

test("readLocalKicad3dModel resolves relative paths from baseDirs, falls back to cwd, and handles file:// URLs", async () => {
  const originalCwd = process.cwd()
  const tmpRoot = mkdtempSync(path.join(os.tmpdir(), "tsci-kicad-3d-"))
  const cwdRoot = path.join(tmpRoot, "cwd-root")
  const boardDir = path.join(tmpRoot, "boards", "nested")
  const staticAssetSubdir = path.join(cwdRoot, "assets")
  mkdirSync(cwdRoot, { recursive: true })
  mkdirSync(boardDir, { recursive: true })
  mkdirSync(staticAssetSubdir, { recursive: true })

  const boardModelPath = path.join(boardDir, "local-chip.step")
  const cwdStaticModelPath = path.join(staticAssetSubdir, "bundled-chip.step")
  const fileUrlModelPath = path.join(tmpRoot, "direct-url-chip.step")
  writeFileSync(boardModelPath, "BOARD-STEP-DATA")
  writeFileSync(cwdStaticModelPath, "CWD-STATIC-STEP-DATA")
  writeFileSync(fileUrlModelPath, "FILE-URL-STEP-DATA")

  try {
    process.chdir(cwdRoot)

    const fromBaseDir = await readLocalKicad3dModel("./local-chip.step", {
      baseDirs: [boardDir],
    })
    expect(fromBaseDir.toString("utf-8")).toBe("BOARD-STEP-DATA")

    const fromCwdFallback = await readLocalKicad3dModel(
      "./assets/bundled-chip.step",
      {
        baseDirs: [boardDir],
      },
    )
    expect(fromCwdFallback.toString("utf-8")).toBe("CWD-STATIC-STEP-DATA")

    const fromFileUrl = await readLocalKicad3dModel(
      pathToFileURL(fileUrlModelPath).href,
      {
        baseDirs: [boardDir],
      },
    )
    expect(fromFileUrl.toString("utf-8")).toBe("FILE-URL-STEP-DATA")
  } finally {
    process.chdir(originalCwd)
    rmSync(tmpRoot, { recursive: true, force: true })
  }
})
