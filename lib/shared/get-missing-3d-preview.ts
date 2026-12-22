import path from "node:path"
import type { TscircuitProjectConfig } from "lib/project-config"
import { getCircuitJsonOutputDirName } from "./circuit-json-build-cache"
import { shouldIgnorePath } from "./should-ignore-path"

// A filtered build (e.g. --pcb-svgs) or a custom dist directory can be
// missing the thumbnail. Render only from files selected for this upload.
export const getMissing3dPreview = async (
  files: { file_path: string; content_text?: string }[],
  config: TscircuitProjectConfig | null,
) => {
  if (config?.build?.previewImages === false) return

  const dist = files.filter((file) => file.file_path.startsWith("dist/"))
  const circuits = dist.filter((file) =>
    file.file_path.endsWith("/circuit.json"),
  )
  if (!circuits.length) return

  const entrypoint = config?.previewComponentPath || config?.mainEntrypoint
  const preferredDir = entrypoint
    ? getCircuitJsonOutputDirName(entrypoint).replaceAll("\\", "/")
    : "index"
  const preferred = path.posix.join("dist", preferredDir, "circuit.json")
  const circuit =
    circuits.find((file) => file.file_path === preferred) ??
    circuits.find((file) => file.file_path === "dist/index/circuit.json") ??
    circuits[0]
  if (!circuit?.content_text) return

  const dir = path.posix.dirname(circuit.file_path)
  const filePath = path.posix.join(dir, "3d.png")
  if (dist.some((file) => file.file_path === filePath)) return
  if (shouldIgnorePath(filePath, config?.ignoredFiles)) return

  const json = JSON.parse(circuit.content_text)
  if (!Array.isArray(json) || !json.some((el) => el?.type === "pcb_board")) {
    return
  }

  const { render3dThumbnail } = await import("./render-3d-thumbnail")
  const png = await render3dThumbnail(json)
  return {
    file_path: filePath,
    content_base64: Buffer.from(png).toString("base64"),
  }
}
