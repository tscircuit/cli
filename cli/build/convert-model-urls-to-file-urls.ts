import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

const MODEL_URL_KEYS = [
  "model_glb_url",
  "glb_model_url",
  "model_stl_url",
  "stl_model_url",
  "model_obj_url",
  "obj_model_url",
  "model_gltf_url",
  "gltf_model_url",
  "model_step_url",
  "step_model_url",
  "model_wrl_url",
  "wrl_model_url",
] as const

const WINDOWS_ABSOLUTE_PATH_REGEX = /^[a-zA-Z]:[\\/]/
const URI_SCHEME_REGEX = /^[a-zA-Z][a-zA-Z\d+\-.]*:/

const toFileUrlFromAbsolutePath = (absolutePath: string): string => {
  if (
    process.platform !== "win32" &&
    WINDOWS_ABSOLUTE_PATH_REGEX.test(absolutePath)
  ) {
    return new URL(`file:///${encodeURI(absolutePath.replace(/\\/g, "/"))}`)
      .href
  }
  return pathToFileURL(absolutePath).href
}

/**
 * Convert local file paths in model URLs to file:// URLs for fetch() compatibility.
 * The circuit-json-to-gltf library uses fetch() to load GLB/STL/OBJ/GLTF/STEP files,
 * which requires proper URLs rather than local file paths.
 */
export const convertModelUrlsToFileUrls = (
  circuitJson: any[],
  options?: { baseDirs?: string[] },
): any[] => {
  const searchDirs = Array.from(
    new Set(
      [...(options?.baseDirs ?? []), process.cwd()]
        .filter((dir): dir is string => Boolean(dir))
        .map((dir) => path.resolve(dir)),
    ),
  )

  return circuitJson.map((element) => {
    if (!element || typeof element !== "object") return element

    const updated = { ...element }
    for (const key of MODEL_URL_KEYS) {
      const value = updated[key]
      if (typeof value !== "string" || value.length === 0) continue

      const isWindowsAbs = WINDOWS_ABSOLUTE_PATH_REGEX.test(value)
      if (!isWindowsAbs && URI_SCHEME_REGEX.test(value)) continue

      if (value.startsWith("/") || isWindowsAbs) {
        updated[key] = toFileUrlFromAbsolutePath(value)
        continue
      }

      const existingCandidate = searchDirs
        .map((dir) => path.resolve(dir, value))
        .find((candidate) => fs.existsSync(candidate))

      if (existingCandidate) {
        updated[key] = pathToFileURL(existingCandidate).href
      } else if (value.startsWith(".")) {
        updated[key] = pathToFileURL(
          path.resolve(searchDirs[0] ?? process.cwd(), value),
        ).href
      }
    }
    return updated
  })
}
