import type { AnyCircuitElement } from "circuit-json"
import { getCircuitJsonToGltfOptions } from "./get-circuit-json-to-gltf-options"

/** Every drawing view loads its geometry here, so all views share one frame. */
export const loadDrawingGltf = async (
  geometry: AnyCircuitElement[],
  options: { foldPcbs?: boolean } = {},
) => {
  const { convertCircuitJsonToGltf } = await import("circuit-json-to-gltf")
  const { loadGLTFWithResourcesFromURL } = await import("poppygl")
  const glb = await convertCircuitJsonToGltf(geometry, {
    ...getCircuitJsonToGltfOptions({ format: "glb" }),
    includeModels: true,
    showBoundingBoxes: false,
    ...options,
  })
  return loadGLTFWithResourcesFromURL(
    `data:model/gltf-binary;base64,${Buffer.from(glb as ArrayBuffer).toString("base64")}`,
  )
}
