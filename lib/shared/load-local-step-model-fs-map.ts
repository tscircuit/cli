import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import type { AnyCircuitElement } from "circuit-json"

const isRemoteUrl = (value: string) => /^https?:\/\//i.test(value)
const isFileUrl = (value: string) => /^file:\/\//i.test(value)

function resolveLocalStepPath(
  modelUrl: string,
  baseDirs: string[],
): string | null {
  if (isFileUrl(modelUrl)) {
    try {
      const filePath = fileURLToPath(modelUrl)
      return existsSync(filePath) ? filePath : null
    } catch {
      return null
    }
  }

  if (path.isAbsolute(modelUrl)) {
    return existsSync(modelUrl) ? modelUrl : null
  }

  const candidates = [
    ...new Set([...baseDirs, process.cwd()].map((dir) => path.resolve(dir))),
  ]
  for (const dir of candidates) {
    const localPath = path.resolve(dir, modelUrl)
    if (existsSync(localPath)) return localPath
  }

  return null
}

export async function loadLocalStepModelFsMap(
  circuitJson: AnyCircuitElement[],
  options?: { baseDirs?: string[] },
) {
  const fsMap: Record<string, string> = {}
  const baseDirs = options?.baseDirs ?? []

  for (const element of circuitJson as any[]) {
    if (!element || typeof element !== "object") continue

    const modelUrl = element.model_step_url
    if (typeof modelUrl !== "string" || modelUrl.length === 0) continue
    if (isRemoteUrl(modelUrl) || fsMap[modelUrl]) continue

    const localPath = resolveLocalStepPath(modelUrl, baseDirs)
    if (!localPath) continue

    fsMap[modelUrl] = await readFile(localPath, "utf-8")
  }

  return fsMap
}
