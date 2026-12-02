import fs from "node:fs/promises"
import path from "node:path"

export type Content = Buffer | ArrayBuffer | string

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

export interface WriteVfsOpts {
  vfs: Record<string, string | Uint8Array>
  vfsDir?: string
  outDir: string
}

const CHARS_SAFE_TO_LEAVE_ENCODED = "{}.,<>?/:'[]!@#$^&*() -_=+".split("")

const toPosixPath = (pathStr: string): string => {
  if (!pathStr) return pathStr
  return pathStr
    .replace(/^[A-Za-z]:/, "")
    .split(path.sep)
    .join("/")
}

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

const buildRelativeImportPath = (
  basePath: string,
  filePath: string,
): string => {
  const joined = path.posix.join(toPosixPath(basePath), filePath)
  if (joined.startsWith("./") || joined.startsWith("../")) {
    return joined
  }
  return `./${joined}`
}

async function collectFilesRecursively(
  currentDir: string,
  relPrefix: string,
  visitedRealDirs: Set<string>,
  results: string[],
): Promise<void> {
  const entries = await fs.readdir(currentDir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name)
    const relPosix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name

    if (entry.isDirectory()) {
      const realDir = await fs.realpath(fullPath).catch(() => null)
      if (!realDir || visitedRealDirs.has(realDir)) continue
      visitedRealDirs.add(realDir)
      await collectFilesRecursively(
        fullPath,
        relPosix,
        visitedRealDirs,
        results,
      )
      continue
    }

    if (entry.isFile()) {
      results.push(relPosix)
      continue
    }

    if (entry.isSymbolicLink()) {
      const stats = await fs.stat(fullPath).catch(() => null)
      if (!stats) continue
      if (stats.isDirectory()) {
        const realDir = await fs.realpath(fullPath).catch(() => null)
        if (!realDir || visitedRealDirs.has(realDir)) continue
        visitedRealDirs.add(realDir)
        await collectFilesRecursively(
          fullPath,
          relPosix,
          visitedRealDirs,
          results,
        )
      } else if (stats.isFile()) {
        results.push(relPosix)
      }
    }
  }
}

export async function getMatchingFilePaths({
  dirPath,
  extensions,
  fileMatchFn,
}: SearchOpts): Promise<string[]> {
  if (extensions && fileMatchFn) {
    throw new Error("Cannot provide extensions and fileMatchFn")
  }

  let matcher = fileMatchFn
  if (extensions) {
    const normalizedExts = extensions.map((ext) =>
      ext.startsWith(".") ? ext : `.${ext}`,
    )
    matcher = (filename: string) =>
      normalizedExts.some((ext) => filename.endsWith(ext))
  }
  if (!matcher) {
    matcher = () => true
  }

  const rootRealPath = await fs
    .realpath(dirPath)
    .catch(() => path.resolve(dirPath))
  const visitedRealDirs = new Set<string>([rootRealPath])
  const allFiles: string[] = []
  await collectFilesRecursively(dirPath, "", visitedRealDirs, allFiles)
  allFiles.sort()

  return allFiles.filter((filename) =>
    matcher(filename, path.resolve(dirPath, filename)),
  )
}

export async function getVirtualFileSystemFromDirPath(
  opts: SearchOpts & { contentFormat: "string" },
): Promise<Record<string, string>>
export async function getVirtualFileSystemFromDirPath(
  opts: SearchOpts,
): Promise<Record<string, Content>>
export async function getVirtualFileSystemFromDirPath(
  opts: SearchOpts,
): Promise<Record<string, Content>> {
  const { dirPath, contentFormat = "string" } = opts
  if (contentFormat === "arraybuffer") {
    throw new Error("arraybuffer not yet implemented, contributions welcome")
  }

  const filePaths = await getMatchingFilePaths(opts)
  const vfs: Record<string, Content> = {}
  for (const filePath of filePaths) {
    const fullPath = path.resolve(dirPath, filePath)
    const content = await fs.readFile(fullPath)
    const normalizedPath = toPosixPath(filePath)
    vfs[normalizedPath] =
      contentFormat === "string" ? content.toString("utf8") : content
  }
  return vfs
}

export async function getVirtualFilesystemModuleFromDirPath(
  opts: SearchOpts,
): Promise<string> {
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
      const entries = Object.entries(vfs)
        .map(([filePath, content]) => {
          const normalizedPath = toPosixPath(filePath)
          const buf = Buffer.isBuffer(content)
            ? content
            : Buffer.from(String(content), "utf8")
          if (cf === "buffer") {
            return `  "${normalizedPath}": Buffer.from("${buf.toString("base64")}", "base64")`
          }
          const encoded = replaceSafeEncodedChars(
            encodeURIComponent(buf.toString("utf8")),
          )
          return `  "${normalizedPath}": decodeURIComponent("${encoded}")`
        })
        .join(",\n")
      return `export default {\n${entries}\n}`
    }
    case "require":
    case "import-default":
    case "import-star": {
      if (!opts.targetPath) {
        throw new Error(
          "targetPath is required when using content-format of require,import-default,import-star",
        )
      }
      const basePath = path.relative(
        path.dirname(opts.targetPath),
        opts.dirPath,
      )
      const filePaths = opts.noImportExt
        ? Object.keys(vfs).map((fp) => fp.replace(/\.[^.]+$/, ""))
        : Object.keys(vfs)

      const imports = filePaths
        .map((fp) => {
          const importSpecifier = buildRelativeImportPath(basePath, fp)
          const varName = idsafe(fp)
          if (cf === "require") {
            return `const ${varName} = require("${importSpecifier}")`
          }
          if (cf === "import-default") {
            return `import ${varName} from "${importSpecifier}"`
          }
          return `import * as ${varName} from "${importSpecifier}"`
        })
        .join("\n")

      const exportEntries = filePaths
        .map((fp) => `  "${fp}": ${idsafe(fp)}`)
        .join(",\n")

      return `${imports}\n\nexport default {\n${exportEntries}\n}`
    }
    case "export-pathlist": {
      const items = Object.keys(vfs)
        .map((filePath) => `  "${filePath}"`)
        .join(",\n")
      return `export default [\n${items}\n]`
    }
    case "import-bunfile": {
      if (!opts.targetPath) {
        throw new Error(
          "targetPath is required when using content-format of require,import-default,import-star",
        )
      }
      const basePath = path.relative(
        path.dirname(opts.targetPath),
        opts.dirPath,
      )
      const filePaths = Object.keys(vfs)
      const imports = filePaths
        .map(
          (fp) =>
            `import ${idsafe(fp)} from "${buildRelativeImportPath(basePath, fp)}" with { type: "file" };`,
        )
        .join("\n")
      const exportEntries = filePaths
        .map((fp) => `  "${fp}": file(${idsafe(fp)})`)
        .join(",\n")

      return `${imports}\n\nimport { file } from "bun";\n\nexport default {\n${exportEntries}\n}`
    }
    default: {
      throw new Error(`Unknown content format: ${cf}`)
    }
  }
}

export async function writeVfsToDirectory({
  vfs,
  vfsDir,
  outDir,
}: WriteVfsOpts): Promise<void> {
  const normalizedVfsDir = vfsDir ? toPosixPath(vfsDir) : undefined
  for (const [filePath, content] of Object.entries(vfs)) {
    const normalizedFilePath = toPosixPath(filePath)
    if (normalizedVfsDir && !normalizedFilePath.startsWith(normalizedVfsDir)) {
      continue
    }
    const relativePath = normalizedVfsDir
      ? path.posix.relative(normalizedVfsDir, normalizedFilePath)
      : normalizedFilePath
    const outputPath = path.resolve(outDir, relativePath)
    await fs.mkdir(path.dirname(outputPath), { recursive: true })
    await fs.writeFile(outputPath, content)
  }
}
