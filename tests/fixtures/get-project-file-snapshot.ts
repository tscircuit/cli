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
    files[relativePath] = await readFile(
      path.join(tmpDir, relativePath),
      "utf8",
    )
  }
  return (
    Object.entries(files)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([filePath, contents]) => `--- ${filePath} ---\n${contents}`)
      .join("\n") || "(empty)"
  )
}
