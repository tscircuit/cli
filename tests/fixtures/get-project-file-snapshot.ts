import { readdir, readFile } from "node:fs/promises"
import path from "node:path"

export async function getProjectFileSnapshot(tmpDir: string) {
  const files: Record<string, string> = {}
  const entries = await readdir(tmpDir, {
    recursive: true,
    withFileTypes: true,
  })
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const relativePath = path
      .relative(tmpDir, path.join(entry.parentPath, entry.name))
      .split(path.sep)
      .join("/")
    if (relativePath.startsWith(".config/")) continue
    const contents = await readFile(path.join(tmpDir, relativePath))
    files[relativePath] = contents.includes(0)
      ? `base64: ${contents.toString("base64")}\n`
      : contents.toString("utf8")
  }
  return (
    Object.entries(files)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([filePath, contents]) => `--- ${filePath} ---\n${contents}`)
      .join("\n") || "(empty)"
  )
}
