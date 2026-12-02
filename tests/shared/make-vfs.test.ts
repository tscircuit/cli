import { describe, expect, test } from "bun:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import {
  getMatchingFilePaths,
  getVirtualFileSystemFromDirPath,
  getVirtualFilesystemModuleFromDirPath,
  writeVfsToDirectory,
} from "lib/shared/make-vfs"

describe("make-vfs internal shim", () => {
  test("getMatchingFilePaths collects nested files, dotfiles, and filters deterministically", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "tsci-make-vfs-"))
    try {
      await fs.mkdir(path.join(tmpDir, "nested", "deep"), { recursive: true })
      await fs.mkdir(path.join(tmpDir, ".hidden"), { recursive: true })
      await fs.writeFile(path.join(tmpDir, "root.tsx"), "export default 1")
      await fs.writeFile(
        path.join(tmpDir, "nested", "sub.ts"),
        "export const a = 1",
      )
      await fs.writeFile(path.join(tmpDir, "nested", "deep", "note.md"), "# hi")
      await fs.writeFile(path.join(tmpDir, ".hidden", "meta.json"), "{}")

      const allFiles = await getMatchingFilePaths({ dirPath: tmpDir })
      expect(allFiles).toEqual([
        ".hidden/meta.json",
        "nested/deep/note.md",
        "nested/sub.ts",
        "root.tsx",
      ])

      const tsFiles = await getMatchingFilePaths({
        dirPath: tmpDir,
        extensions: ["ts", ".tsx"],
      })
      expect(tsFiles).toEqual(["nested/sub.ts", "root.tsx"])

      const passedFullPaths: string[] = []
      const filtered = await getMatchingFilePaths({
        dirPath: tmpDir,
        fileMatchFn: (relPath, fullPath) => {
          passedFullPaths.push(fullPath)
          return !relPath.startsWith(".") && relPath.endsWith(".md")
        },
      })
      expect(filtered).toEqual(["nested/deep/note.md"])
      expect(passedFullPaths).toContain(
        path.resolve(tmpDir, "nested/deep/note.md"),
      )

      await expect(
        getMatchingFilePaths({
          dirPath: tmpDir,
          extensions: ["ts"],
          fileMatchFn: () => true,
        }),
      ).rejects.toThrow("Cannot provide extensions and fileMatchFn")
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true })
    }
  })

  test("getVirtualFileSystemFromDirPath reads string and Buffer contents", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "tsci-vfs-read-"))
    try {
      await fs.mkdir(path.join(tmpDir, "pcb"), { recursive: true })
      await fs.writeFile(path.join(tmpDir, "pcb", "a.txt"), "hello world")
      await fs.writeFile(
        path.join(tmpDir, "pcb", "b.bin"),
        Uint8Array.from([1, 2, 3, 255]),
      )

      const asStrings = await getVirtualFileSystemFromDirPath({
        dirPath: tmpDir,
        contentFormat: "string",
        extensions: ["txt"],
      })
      expect(asStrings).toEqual({ "pcb/a.txt": "hello world" })

      const asBuffers = await getVirtualFileSystemFromDirPath({
        dirPath: tmpDir,
        contentFormat: "buffer",
        extensions: ["bin"],
      })
      expect(Buffer.isBuffer(asBuffers["pcb/b.bin"])).toBe(true)
      expect(Array.from(asBuffers["pcb/b.bin"] as Buffer)).toEqual([
        1, 2, 3, 255,
      ])

      await expect(
        getVirtualFileSystemFromDirPath({
          dirPath: tmpDir,
          contentFormat: "arraybuffer",
        }),
      ).rejects.toThrow("arraybuffer not yet implemented")
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true })
    }
  })

  test("getVirtualFilesystemModuleFromDirPath formats string, buffer, pathlist, and import-default modules", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "tsci-vfs-mod-"))
    try {
      const filesDir = path.join(tmpDir, "routes")
      await fs.mkdir(filesDir, { recursive: true })
      await fs.writeFile(
        path.join(filesDir, "hello-world.ts"),
        'const x = "100% ok";\n',
      )

      const stringMod = await getVirtualFilesystemModuleFromDirPath({
        dirPath: filesDir,
        contentFormat: "string",
      })
      const stringModPath = path.join(tmpDir, "vfs-string.mjs")
      await fs.writeFile(stringModPath, stringMod)
      const imported = await import(pathToFileURL(stringModPath).href)
      expect(imported.default).toEqual({
        "hello-world.ts": 'const x = "100% ok";\n',
      })

      const bufferMod = await getVirtualFilesystemModuleFromDirPath({
        dirPath: filesDir,
        contentFormat: "buffer",
      })
      expect(bufferMod).toContain('Buffer.from("')

      const listMod = await getVirtualFilesystemModuleFromDirPath({
        dirPath: filesDir,
        contentFormat: "export-pathlist",
      })
      expect(listMod).toContain('"hello-world.ts"')

      const importMod = await getVirtualFilesystemModuleFromDirPath({
        dirPath: filesDir,
        targetPath: path.join(tmpDir, "generated.ts"),
        contentFormat: "import-default",
        noImportExt: true,
      })
      expect(importMod).toContain(
        'import _hello_world from "./routes/hello-world"',
      )
      expect(importMod).toContain('"hello-world": _hello_world')

      await expect(
        getVirtualFilesystemModuleFromDirPath({
          dirPath: filesDir,
          contentFormat: "import-default",
        }),
      ).rejects.toThrow("targetPath is required")
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true })
    }
  })

  test("writeVfsToDirectory writes filtered VFS entries to output directory", async () => {
    const outDir = await fs.mkdtemp(path.join(os.tmpdir(), "tsci-vfs-write-"))
    try {
      await writeVfsToDirectory({
        vfs: {
          "routes/api/ping.ts": "export default 'pong'",
          "other/ignore.txt": "skip",
        },
        vfsDir: "routes",
        outDir,
      })

      const ping = await fs.readFile(
        path.join(outDir, "api", "ping.ts"),
        "utf8",
      )
      expect(ping).toBe("export default 'pong'")
      await expect(fs.stat(path.join(outDir, "other"))).rejects.toThrow()
    } finally {
      await fs.rm(outDir, { recursive: true, force: true })
    }
  })

  test("Bun.build plugin redirects transitive make-vfs imports without glob/minimatch/brace-expansion", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "tsci-vfs-bundle-"))
    try {
      const shimPath = path.resolve(
        import.meta.dir,
        "../../lib/shared/make-vfs.ts",
      )
      const depDir = path.join(tmpDir, "node_modules", "transitive-consumer")
      await fs.mkdir(depDir, { recursive: true })
      await fs.writeFile(
        path.join(depDir, "package.json"),
        JSON.stringify({ name: "transitive-consumer", type: "module" }),
      )
      await fs.writeFile(
        path.join(depDir, "index.js"),
        'import { getMatchingFilePaths } from "make-vfs";\nexport { getMatchingFilePaths };\n',
      )
      const entryPath = path.join(tmpDir, "entry.ts")
      await fs.writeFile(
        entryPath,
        'export { getMatchingFilePaths } from "transitive-consumer";\n',
      )

      const built = await Bun.build({
        entrypoints: [entryPath],
        target: "node",
        plugins: [
          {
            name: "replace-make-vfs",
            setup(build) {
              build.onResolve({ filter: /^make-vfs$/ }, () => ({
                path: shimPath,
              }))
            },
          },
        ],
      })

      expect(built.success).toBe(true)
      const code = await built.outputs[0]!.text()
      expect(code).not.toContain("glob-promise")
      expect(code).not.toContain("node_modules/minimatch")
      expect(code).not.toContain("node_modules/brace-expansion")
      expect(code).toContain("collectFilesRecursively")
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true })
    }
  })
})
