import type { AnyCircuitElement } from "circuit-json"
import {
  type CameraOptions,
  type CameraPreset,
  type CircuitJson3dBaseOptions,
  applyCameraPreset,
  convertCircuitJsonTo3dGlb,
  getDefaultCameraForCircuitJson,
  renderCircuitJsonTo3dPng,
} from "circuit-json-to-3d-png"
import { vec3 } from "gl-matrix"
import {
  type DrawCall,
  computeWorldAABB,
  createSceneFromGLTF,
  createUint8Bitmap,
  encodePNG,
  loadGLTFWithResourcesFromURL,
  renderGLTFToPNGFromGLB,
  renderSceneFromGLTF,
} from "poppygl"

export const DEFAULT_3D_PNG_WIDTH = 800
export const DEFAULT_3D_PNG_HEIGHT = 600
export const DEFAULT_3D_FIT_MARGIN = 0.08

export type ThreeDRenderSettings = {
  cameraPreset?: CameraPreset
  width?: number
  height?: number
  supersampling?: number
  zoom?: number
  fit?: boolean
}

export type RenderConfigured3dPngOptions = CircuitJson3dBaseOptions &
  ThreeDRenderSettings & {
    /**
     * When true and no custom sizing/zoom/fit/supersampling options are set,
     * delegate directly to `renderCircuitJsonTo3dPng` so existing repositories'
     * committed `*-3d.snap.png` snapshots remain byte-for-byte compatible.
     */
    preserveLegacyDefaultSnapshot?: boolean
  }

export function hasCustom3dRenderSettings(
  options?: ThreeDRenderSettings,
): boolean {
  if (!options) return false
  return Boolean(
    options.width !== undefined ||
      options.height !== undefined ||
      options.supersampling !== undefined ||
      options.zoom !== undefined ||
      options.fit,
  )
}

export function resolve3dDimensions(options?: {
  width?: number
  height?: number
}): { width: number; height: number } {
  const width = options?.width
  const height = options?.height
  if (width !== undefined && height !== undefined) {
    return { width, height }
  }
  if (width !== undefined) {
    return {
      width,
      height: Math.max(
        1,
        Math.round((width * DEFAULT_3D_PNG_HEIGHT) / DEFAULT_3D_PNG_WIDTH),
      ),
    }
  }
  if (height !== undefined) {
    return {
      width: Math.max(
        1,
        Math.round((height * DEFAULT_3D_PNG_WIDTH) / DEFAULT_3D_PNG_HEIGHT),
      ),
      height,
    }
  }
  return {
    width: DEFAULT_3D_PNG_WIDTH,
    height: DEFAULT_3D_PNG_HEIGHT,
  }
}

export function apply3dCameraZoom(
  camera: CameraOptions,
  zoom?: number,
): CameraOptions {
  if (zoom === undefined) return camera
  if (!Number.isFinite(zoom) || zoom <= 0) {
    throw new Error("--zoom must be a positive number.")
  }
  if (zoom === 1) return camera

  return {
    ...camera,
    camPos: [
      camera.lookAt[0] + (camera.camPos[0] - camera.lookAt[0]) / zoom,
      camera.lookAt[1] + (camera.camPos[1] - camera.lookAt[1]) / zoom,
      camera.lookAt[2] + (camera.camPos[2] - camera.lookAt[2]) / zoom,
    ],
  }
}

export function fit3dCameraToScene(
  drawCalls: readonly DrawCall[],
  baseCamera: CameraOptions,
  aspect: number,
  margin = DEFAULT_3D_FIT_MARGIN,
): CameraOptions {
  const meshDraws = drawCalls.filter(
    (dc) => !(dc as DrawCall & { isInfiniteGrid?: boolean }).isInfiniteGrid,
  )
  if (!meshDraws.length) return baseCamera

  const aabb = computeWorldAABB(meshDraws)
  if (![...aabb.min, ...aabb.max].every(Number.isFinite)) {
    return baseCamera
  }

  const lookAt: [number, number, number] = [
    0.5 * (aabb.min[0]! + aabb.max[0]!),
    0.5 * (aabb.min[1]! + aabb.max[1]!),
    0.5 * (aabb.min[2]! + aabb.max[2]!),
  ]

  const rawDir = vec3.fromValues(
    baseCamera.camPos[0] - baseCamera.lookAt[0],
    baseCamera.camPos[1] - baseCamera.lookAt[1],
    baseCamera.camPos[2] - baseCamera.lookAt[2],
  )
  const cameraDir =
    vec3.squaredLength(rawDir) > 0
      ? vec3.normalize(vec3.create(), rawDir)
      : vec3.fromValues(0, 1, 0)
  const forward = vec3.negate(vec3.create(), cameraDir)

  // Match poppygl's buildCameraWorldMatrix(eye, forward, worldUp = [0, 1, 0])
  const worldUp = vec3.fromValues(0, 1, 0)
  let right = vec3.cross(vec3.create(), forward, worldUp)
  if (vec3.squaredLength(right) < 1e-12) {
    right = vec3.cross(vec3.create(), forward, vec3.fromValues(0, 0, -1))
  }
  vec3.normalize(right, right)
  const camUp = vec3.normalize(
    vec3.create(),
    vec3.cross(vec3.create(), right, forward),
  )

  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 4 / 3
  const fovRad = Math.min(
    Math.max((baseCamera.fov * Math.PI) / 180, 0.01),
    Math.PI - 0.01,
  )
  const marginScale = 1 + Math.max(0, margin)
  const tanHalfY = Math.max(1e-5, Math.tan(fovRad / 2) / marginScale)
  const tanHalfX = Math.max(1e-5, tanHalfY * safeAspect)

  let requiredDistance = 0
  const worldVertex = vec3.create()

  for (const dc of meshDraws) {
    const { positions, model } = dc
    for (let i = 0; i + 2 < positions.length; i += 3) {
      vec3.set(worldVertex, positions[i]!, positions[i + 1]!, positions[i + 2]!)
      vec3.transformMat4(worldVertex, worldVertex, model)

      const ux = worldVertex[0] - lookAt[0]
      const uy = worldVertex[1] - lookAt[1]
      const uz = worldVertex[2] - lookAt[2]

      const un = ux * cameraDir[0] + uy * cameraDir[1] + uz * cameraDir[2]
      const ur = Math.abs(ux * right[0] + uy * right[1] + uz * right[2])
      const uu = Math.abs(ux * camUp[0] + uy * camUp[1] + uz * camUp[2])

      const distH = un + ur / tanHalfX
      const distV = un + uu / tanHalfY
      const distNear = un + 0.1
      if (distH > requiredDistance) requiredDistance = distH
      if (distV > requiredDistance) requiredDistance = distV
      if (distNear > requiredDistance) requiredDistance = distNear
    }
  }

  const distance = Math.max(requiredDistance, 1)
  return {
    camPos: [
      lookAt[0] + cameraDir[0] * distance,
      lookAt[1] + cameraDir[1] * distance,
      lookAt[2] + cameraDir[2] * distance,
    ],
    lookAt,
    fov: baseCamera.fov,
  }
}

export async function renderConfigured3dPng(
  circuitJson: AnyCircuitElement[],
  options: RenderConfigured3dPngOptions = {},
): Promise<Uint8Array> {
  if (
    options.preserveLegacyDefaultSnapshot &&
    !hasCustom3dRenderSettings(options)
  ) {
    return renderCircuitJsonTo3dPng(circuitJson, {
      cameraPreset: options.cameraPreset,
      modelPathBaseDir: options.modelPathBaseDir,
      projectBaseUrl: options.projectBaseUrl,
      authHeaders: options.authHeaders,
      boardTextureResolution: options.boardTextureResolution,
    })
  }

  const { width, height } = resolve3dDimensions(options)
  const supersampling = options.supersampling ?? 1
  if (!Number.isSafeInteger(supersampling) || supersampling < 1) {
    throw new Error("--supersampling must be a positive integer.")
  }

  const [glb, defaultCamera] = await Promise.all([
    convertCircuitJsonTo3dGlb(circuitJson, {
      modelPathBaseDir: options.modelPathBaseDir,
      projectBaseUrl: options.projectBaseUrl,
      authHeaders: options.authHeaders,
      boardTextureResolution: options.boardTextureResolution,
    }),
    getDefaultCameraForCircuitJson(circuitJson),
  ])

  let camera = options.cameraPreset
    ? applyCameraPreset(options.cameraPreset, defaultCamera)
    : defaultCamera

  if (options.fit) {
    const { gltf, resources } = await loadGLTFWithResourcesFromURL(
      `data:model/gltf-binary;base64,${Buffer.from(glb).toString("base64")}`,
    )
    const scene = createSceneFromGLTF(gltf, resources)
    camera = fit3dCameraToScene(scene.drawCalls, camera, width / height)
    camera = apply3dCameraZoom(camera, options.zoom)
    const { bitmap } = renderSceneFromGLTF(
      scene,
      {
        ...camera,
        width,
        height,
        supersampling,
      },
      createUint8Bitmap,
    )
    return encodePNG(bitmap)
  }

  camera = apply3dCameraZoom(camera, options.zoom)
  return renderGLTFToPNGFromGLB(glb, {
    ...camera,
    width,
    height,
    supersampling,
  })
}
