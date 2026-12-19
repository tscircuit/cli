import type { AnyCircuitElement } from "circuit-json"
import {
  applyCameraPreset,
  convertCircuitJsonTo3dGlb,
  getDefaultCameraForCircuitJson,
  renderCircuitJsonTo3dPng,
  type CameraPreset,
} from "circuit-json-to-3d-png"
import { renderGLTFToPNGFromGLB } from "poppygl"

export type Snapshot3dOptions = {
  width?: number
  height?: number
  supersampling?: number
  zoom?: number
}

export const render3dSnapshot = async (
  circuitJson: AnyCircuitElement[],
  cameraPreset?: CameraPreset,
  options?: Snapshot3dOptions,
): Promise<Uint8Array> => {
  if (!options) {
    return renderCircuitJsonTo3dPng(circuitJson, { cameraPreset })
  }

  // Like render3dThumbnail, use the GLB and camera helpers together with
  // poppygl because the pinned PNG wrapper does not forward render options.
  const [glb, defaultCamera] = await Promise.all([
    convertCircuitJsonTo3dGlb(circuitJson),
    getDefaultCameraForCircuitJson(circuitJson),
  ])
  const camera = cameraPreset
    ? applyCameraPreset(cameraPreset, defaultCamera)
    : defaultCamera
  const zoom = options.zoom ?? 1
  const [x, y, z] = camera.lookAt
  const [camX, camY, camZ] = camera.camPos

  return renderGLTFToPNGFromGLB(glb, {
    ...camera,
    camPos: [
      x + (camX - x) / zoom,
      y + (camY - y) / zoom,
      z + (camZ - z) / zoom,
    ],
    ...(options.width !== undefined ? { width: options.width } : {}),
    ...(options.height !== undefined ? { height: options.height } : {}),
    ...(options.supersampling !== undefined
      ? { supersampling: options.supersampling }
      : {}),
  })
}
