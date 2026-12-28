import { expect, test } from "bun:test"
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {
  getMatchingFilePaths,
  getVirtualFileSystemFromDirPath,
  getVirtualFilesystemModuleFromDirPath,
  writeVfsToDirectory,
} from "../../lib/shared/virtual-file-system"
import { getBunBuildConfig } from "../../scripts/bun-build"

test("virtual-file-system walks directories, filters files, and guards symlinks", async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "tsci-vfs-"))
  const externalDir = await mkdtemp(path.join(os.tmpdir(), "tsci-vfs-ext-"))

  try {
    await mkdir(path.join(tmpDir, "nested", "deep"), { recursive: true })
    await mkdir(path.join(tmpDir, ".hidden"), { recursive: true })
    await mkdir(path.join(tmpDir, "pkg-a"), { recursive: true })
    await mkdir(path.join(tmpDir, "pkg-b"), { recursive: true })

    await writeFile(path.join(tmpDir, "index.tsx"), "export default () => null")
    await writeFile(path.join(tmpDir, ".env"), "TOKEN=1")
    await writeFile(path.join(tmpDir, ".hidden", "note.txt"), "hidden-note")
    await writeFile(
      path.join(tmpDir, "nested", "deep", "part.kicad_mod"),
      "(footprint R_0402)",
    )
    await writeFile(path.join(externalDir, "shared.ts"), "export const x = 42")

    // Diamond symlinks to the same external directory should both enumerate,
    // while a cycle back to tmpDir and a dangling symlink must not loop or throw.
    await symlink(externalDir, path.join(tmpDir, "pkg-a", "linked"))
    await symlink(externalDir, path.join(tmpDir, "pkg-b", "linked"))
    await symlink(tmpDir, path.join(tmpDir, "nested", "loop-root"))
    await symlink(
      path.join(tmpDir, "does-not-exist.ts"),
      path.join(tmpDir, "dangling.ts"),
    )

    const allPaths = await getMatchingFilePaths({ dirPath: tmpDir })
    expect(allPaths).toEqual([
      ".env",
      ".hidden/note.txt",
      "index.tsx",
      "nested/deep/part.kicad_mod",
      "pkg-a/linked/shared.ts",
      "pkg-b/linked/shared.ts",
    ])

    const tsOnly = await getMatchingFilePaths({
      dirPath: tmpDir,
      extensions: ["ts", "tsx"],
    })
    expect(tsOnly).toEqual([
      "index.tsx",
      "pkg-a/linked/shared.ts",
      "pkg-b/linked/shared.ts",
    ])

    await expect(
      getMatchingFilePaths({
        dirPath: tmpDir,
        extensions: ["ts"],
        fileMatchFn: () => true,
      }),
    ).rejects.toThrow("Cannot provide extensions and fileMatchFn")

    expect(
      await getMatchingFilePaths({
        dirPath: path.join(tmpDir, "missing-subdir"),
      }),
    ).toEqual([])

    const stringVfs = await getVirtualFileSystemFromDirPath({
      dirPath: tmpDir,
      fileMatchFn: (filename) => filename.endsWith(".kicad_mod"),
      contentFormat: "string",
    })
    expect(stringVfs).toEqual({
      "nested/deep/part.kicad_mod": "(footprint R_0402)",
    })

    const bufferVfs = await getVirtualFileSystemFromDirPath({
      dirPath: tmpDir,
      extensions: ["kicad_mod"],
      contentFormat: "buffer",
    })
    expect(Buffer.isBuffer(bufferVfs["nested/deep/part.kicad_mod"])).toBe(true)
    expect(bufferVfs["nested/deep/part.kicad_mod"]?.toString("utf8")).toBe(
      "(footprint R_0402)",
    )

    const pathlistModule = await getVirtualFilesystemModuleFromDirPath({
      dirPath: tmpDir,
      extensions: ["tsx"],
      contentFormat: "export-pathlist",
    })
    expect(pathlistModule).toContain('"index.tsx"')

    const outDir = path.join(tmpDir, "written-out")
    await writeVfsToDirectory({
      vfs: { "sub/hello.txt": "world" },
      outDir,
    })
    expect(await readFile(path.join(outDir, "sub", "hello.txt"), "utf8")).toBe(
      "world",
    )
  } finally {
    await rm(tmpDir, { recursive: true, force: true })
    await rm(externalDir, { recursive: true, force: true })
  }
})

test("CLI and library bundles exclude make-vfs, minimatch, and brace-expansion", async () => {
  const outDir = await mkdtemp(path.join(os.tmpdir(), "tsci-cli-bundle-"))

  try {
    const result = await Bun.build(getBunBuildConfig(outDir))
    expect(result.success).toBe(true)

    const expectedOutputs = [
      "cli/main.js",
      "cli/build/build.worker.js",
      "cli/snapshot/snapshot.worker.js",
      "lib/index.js",
    ]

    for (const relativeOutput of expectedOutputs) {
      const content = await readFile(path.join(outDir, relativeOutput), "utf8")
      expect(content).not.toContain("make-vfs/dist")
      expect(content).not.toContain("glob-promise")
      expect(content).not.toContain("minimatch")
      expect(content).not.toContain("brace-expansion")
    }
  } finally {
    await rm(outDir, { recursive: true, force: true })
  }
})
