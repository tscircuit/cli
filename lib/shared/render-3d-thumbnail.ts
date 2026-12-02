import type { AnyCircuitElement } from "circuit-json"
import {
  convertCircuitJsonTo3dGlb,
  getDefaultCameraForCircuitJson,
} from "circuit-json-to-3d-png"
import { renderGLTFToPNGFromGLB } from "poppygl"
import { convertModelUrlsToFileUrls } from "../../cli/build/convert-model-urls-to-file-urls"

export const render3dThumbnail = async (
  circuitJson: AnyCircuitElement[],
  options?: { baseDirs?: string[] },
): Promise<Uint8Array> => {
  const normalizedCircuitJson = convertModelUrlsToFileUrls(
    circuitJson,
    options,
  ) as AnyCircuitElement[]
  const [glb, camera] = await Promise.all([
    convertCircuitJsonTo3dGlb(normalizedCircuitJson),
    getDefaultCameraForCircuitJson(normalizedCircuitJson),
  ])

  // The wrapper's PNG renderer does not forward the realistic option.
  return renderGLTFToPNGFromGLB(glb, {
    ...camera,
    width: 480,
    height: 320,
    supersampling: 2,
    realistic: true,
  })
}
