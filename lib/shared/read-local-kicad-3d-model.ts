import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const readLocalKicad3dModel = async (
  modelPath: string,
  options?: { baseDirs?: string[] },
): Promise<Buffer> => {
  if (modelPath.startsWith("file://")) {
    return fs.promises.readFile(fileURLToPath(modelPath))
  }

  if (path.isAbsolute(modelPath)) {
    return fs.promises.readFile(modelPath)
  }

  const searchDirs = Array.from(
    new Set(
      [...(options?.baseDirs ?? []), process.cwd()]
        .filter((dir): dir is string => Boolean(dir))
        .map((dir) => path.resolve(dir)),
    ),
  )

  for (const dir of searchDirs) {
    const candidate = path.resolve(dir, modelPath)
    if (fs.existsSync(candidate)) {
      return fs.promises.readFile(candidate)
    }
  }

  const fallbackDir = searchDirs[0] ?? process.cwd()
  return fs.promises.readFile(path.resolve(fallbackDir, modelPath))
}
