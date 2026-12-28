import type { Dirent } from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"

export type ContentFormat =
  | "buffer"
  | "string"
  | "arraybuffer"
  | "import-star"
  | "import-default"
  | "require"
  | "export-pathlist"
  | "import-bunfile"

export interface SearchOpts {
  dirPath: string
  targetPath?: string
  extensions?: string[]
  fileMatchFn?: (filename: string, fullPath: string) => boolean
  contentFormat?: ContentFormat
  noImportExt?: boolean
}

const CHARS_SAFE_TO_LEAVE_ENCODED = "{}.,<>?/:'[]!@#$^&*() -_=+".split("")

const replaceSafeEncodedChars = (encoded: string): string => {
  let result = encoded
  for (const char of CHARS_SAFE_TO_LEAVE_ENCODED) {
    const encodedChar = encodeURIComponent(char)
    if (char === encodedChar) continue
    result = result.replaceAll(encodedChar, char)
  }
  return result
}

const idsafe = (value: string): string =>
  `_${value.replace(/[^a-zA-Z0-9]/g, "_")}`

const toPosixPath = (pathStr: string): string => {
  if (!pathStr) return pathStr
  return pathStr
    .replace(/^[A-Za-z]:/, "")
    .replaceAll("\\", "/")
    .split(path.sep)
    .join("/")
}

export const getMatchingFilePaths = async ({
  dirPath,
  extensions,
  fileMatchFn,
}: SearchOpts): Promise<string[]> => {
  if (extensions && fileMatchFn) {
    throw new Error("Cannot provide extensions and fileMatchFn")
  }

  const matchFile: (filename: string, fullPath: string) => boolean = extensions
    ? (filename) =>
        extensions.some((ext) =>
          filename.endsWith(ext.startsWith(".") ? ext : `.${ext}`),
        )
    : (fileMatchFn ?? (() => true))

  const resolvedRoot = path.resolve(dirPath)
  const rootRealPath = await fs.realpath(resolvedRoot).catch(() => resolvedRoot)
  const matchedPaths: string[] = []

  const walkDirectory = async (
    currentDir: string,
    relativePrefix: string,
    ancestorRealDirs: ReadonlySet<string>,
  ): Promise<void> => {
    let entries: Dirent[]
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
        return
      }
      throw error
    }

    for (const entry of entries) {
      const entryFullPath = path.join(currentDir, entry.name)
      const relativePosixPath = relativePrefix
        ? `${relativePrefix}/${entry.name}`
        : entry.name

      if (entry.isFile()) {
        if (matchFile(relativePosixPath, entryFullPath)) {
          matchedPaths.push(relativePosixPath)
        }
        continue
      }

      if (entry.isDirectory()) {
        const subRealPath = await fs
          .realpath(entryFullPath)
          .catch(() => entryFullPath)
        if (ancestorRealDirs.has(subRealPath)) continue
        const nextAncestors = new Set(ancestorRealDirs)
        nextAncestors.add(subRealPath)
        await walkDirectory(entryFullPath, relativePosixPath, nextAncestors)
        continue
      }

      if (entry.isSymbolicLink()) {
        const targetStat = await fs.stat(entryFullPath).catch(() => null)
        if (!targetStat) continue

        if (targetStat.isFile()) {
          if (matchFile(relativePosixPath, entryFullPath)) {
            matchedPaths.push(relativePosixPath)
          }
          continue
        }

        if (targetStat.isDirectory()) {
          const targetRealPath = await fs
            .realpath(entryFullPath)
            .catch(() => null)
          if (!targetRealPath || ancestorRealDirs.has(targetRealPath)) continue
          const nextAncestors = new Set(ancestorRealDirs)
          nextAncestors.add(targetRealPath)
          await walkDirectory(entryFullPath, relativePosixPath, nextAncestors)
        }
      }
    }
  }

  await walkDirectory(resolvedRoot, "", new Set([rootRealPath]))
  matchedPaths.sort()
  return matchedPaths
}

export const getVirtualFileSystemFromDirPath = async (
  opts: SearchOpts,
): Promise<Record<string, Buffer | string>> => {
  const { dirPath, contentFormat = "string" } = opts
  const filePaths = await getMatchingFilePaths(opts)
  const vfs: Record<string, Buffer | string> = {}

  for (const filePath of filePaths) {
    const fullPath = path.resolve(dirPath, filePath)
    const content = await fs.readFile(fullPath)
    const normalizedPath = toPosixPath(filePath)
    vfs[normalizedPath] =
      contentFormat === "buffer" ? content : content.toString("utf8")
  }

  return vfs
}

export const getVirtualFilesystemModuleFromDirPath = async (
  opts: SearchOpts,
): Promise<string> => {
  const cf = opts.contentFormat ?? "buffer"
  if (cf === "arraybuffer") {
    throw new Error("arraybuffer not yet implemented, contributions welcome")
  }

  const vfs = await getVirtualFileSystemFromDirPath({
    ...opts,
    contentFormat: cf === "buffer" ? "buffer" : "string",
  })

  switch (cf) {
    case "buffer":
    case "string": {
      return `export default {\n${Object.entries(vfs)
        .map(([filePath, content]) =>
          cf === "buffer"
            ? `  "${toPosixPath(filePath)}": Buffer.from("${(
                Buffer.isBuffer(content)
                  ? content
                  : Buffer.from(String(content))
              ).toString("base64")}", "base64")`
            : `  "${toPosixPath(filePath)}": decodeURIComponent("${replaceSafeEncodedChars(
                encodeURIComponent(String(content)),
              )}")`,
        )
        .join(",\n")}\n}`
    }
    case "require":
    case "import-default":
    case "import-star": {
      if (!opts.targetPath) {
        throw new Error(
          "targetPath is required when using content-format of require,import-default,import-star",
        )
      }
      const basePath = toPosixPath(
        path.relative(path.dirname(opts.targetPath), opts.dirPath),
      )
      let filePaths = Object.keys(vfs)
      if (opts.noImportExt) {
        filePaths = filePaths.map((fp) => fp.replace(/\.[^.]+$/, ""))
      }
      return `${filePaths
        .map((fp) => {
          const relImport = toPosixPath(path.posix.join(basePath, fp))
          if (cf === "require") {
            return `const ${idsafe(fp)} = require("./${relImport}")`
          }
          if (cf === "import-default") {
            return `import ${idsafe(fp)} from "./${relImport}"`
          }
          return `import * as ${idsafe(fp)} from "./${relImport}"`
        })
        .join(
          "\n",
        )}\n\nexport default {\n${filePaths.map((fp) => `  "${fp}": ${idsafe(fp)}`).join(",\n")}\n}`
    }
    case "export-pathlist": {
      return `export default [\n${Object.keys(vfs)
        .map((filePath) => `  "${filePath}"`)
        .join(",\n")}\n]`
    }
    case "import-bunfile": {
      if (!opts.targetPath) {
        throw new Error(
          "targetPath is required when using content-format of require,import-default,import-star",
        )
      }
      const basePath = toPosixPath(
        path.relative(path.dirname(opts.targetPath), opts.dirPath),
      )
      const filePaths = Object.keys(vfs)
      return `${filePaths
        .map(
          (fp) =>
            `import ${idsafe(fp)} from "./${toPosixPath(
              path.posix.join(basePath, fp),
            )}" with { type: "file" };`,
        )
        .join(
          "\n",
        )}\n\nimport { file } from "bun";\n\nexport default {\n${filePaths.map((fp) => `  "${fp}": file(${idsafe(fp)})`).join(",\n")}\n}`
    }
  }

  throw new Error(`Unknown content format: ${cf}`)
}

export const writeVfsToDirectory = async (opts: {
  vfs: Record<string, Buffer | string>
  vfsDir?: string
  outDir: string
}): Promise<void> => {
  const { vfs, vfsDir, outDir } = opts
  for (const [filePath, content] of Object.entries(vfs)) {
    if (vfsDir && !filePath.startsWith(vfsDir)) continue
    const relativePath = vfsDir ? path.relative(vfsDir, filePath) : filePath
    const outputPath = path.join(outDir, relativePath)
    await fs.mkdir(path.dirname(outputPath), { recursive: true })
    await fs.writeFile(outputPath, content)
  }
}
