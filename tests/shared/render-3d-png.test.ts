import { expect, test } from "bun:test"
import {
  apply3dCameraZoom,
  renderConfigured3dPng,
  resolve3dDimensions,
} from "lib/shared/render-3d-png"
import { getThreeDRenderSettings } from "lib/shared/three-d-render-options"
import {
  measureOpaqueBounds,
  wideBoard216x84CircuitJson,
} from "../fixtures/three-d-render-fixture"

test("resolve3dDimensions and apply3dCameraZoom handle defaults, single-axis aspect, and zoom scaling", () => {
  expect(resolve3dDimensions()).toEqual({ width: 800, height: 600 })
  expect(resolve3dDimensions({ width: 1600 })).toEqual({
    width: 1600,
    height: 1200,
  })
  expect(resolve3dDimensions({ height: 900 })).toEqual({
    width: 1200,
    height: 900,
  })
  expect(resolve3dDimensions({ width: 1600, height: 600 })).toEqual({
    width: 1600,
    height: 600,
  })

  const baseCam = {
    camPos: [0, 100, -100] as const,
    lookAt: [0, 0, 0] as const,
    fov: 50,
  }
  expect(apply3dCameraZoom(baseCam, 1)).toEqual(baseCam)
  expect(apply3dCameraZoom(baseCam, 2).camPos).toEqual([0, 50, -50])
  expect(apply3dCameraZoom(baseCam, 0.5).camPos).toEqual([0, 200, -200])
  expect(() => apply3dCameraZoom(baseCam, 0)).toThrow("positive")

  expect(
    getThreeDRenderSettings({
      cameraPreset: "top-center-angled",
      scale: 2,
      zoom: 1.25,
      fit: true,
      width: "1200",
      height: "500",
    }),
  ).toEqual({
    cameraPreset: "top-center-angled",
    supersampling: 2,
    zoom: 1.25,
    fit: true,
    width: 1200,
    height: 500,
  })
  expect(() => getThreeDRenderSettings({ supersampling: 2, scale: 4 })).toThrow(
    "different values",
  )
  expect(() => getThreeDRenderSettings({ cameraPreset: "bogus" })).toThrow(
    "Unknown camera preset",
  )
})

test("renderConfigured3dPng tightly fits a 216x84mm wide board without clipping and honors custom dimensions, supersampling, and zoom", async () => {
  const defaultPng = await renderConfigured3dPng(wideBoard216x84CircuitJson, {
    cameraPreset: "top-center-angled",
  })
  const defaultBounds = await measureOpaqueBounds(defaultPng)
  expect(defaultBounds.imageWidth).toBe(800)
  expect(defaultBounds.imageHeight).toBe(600)

  const fitted800Png = await renderConfigured3dPng(wideBoard216x84CircuitJson, {
    cameraPreset: "top-center-angled",
    fit: true,
  })
  const fitted800Bounds = await measureOpaqueBounds(fitted800Png)
  expect(fitted800Bounds.occupiedWidth).toBeGreaterThan(
    defaultBounds.occupiedWidth + 100,
  )
  expect(fitted800Bounds.occupiedWidth).toBeGreaterThan(700)
  expect(fitted800Bounds.minX).toBeGreaterThan(5)
  expect(fitted800Bounds.maxX).toBeLessThan(794)
  expect(fitted800Bounds.minY).toBeGreaterThan(5)
  expect(fitted800Bounds.maxY).toBeLessThan(594)

  const wideFittedPng = await renderConfigured3dPng(
    wideBoard216x84CircuitJson,
    {
      cameraPreset: "top-center-angled",
      width: 1200,
      height: 450,
      supersampling: 2,
      fit: true,
    },
  )
  const wideBounds = await measureOpaqueBounds(wideFittedPng)
  expect(wideBounds.imageWidth).toBe(1200)
  expect(wideBounds.imageHeight).toBe(450)
  expect(wideBounds.occupiedWidth).toBeGreaterThan(1050)
  expect(wideBounds.occupiedHeight).toBeGreaterThan(200)
  expect(wideBounds.minX).toBeGreaterThan(5)
  expect(wideBounds.maxX).toBeLessThan(1194)
  expect(wideBounds.minY).toBeGreaterThan(5)
  expect(wideBounds.maxY).toBeLessThan(444)

  const zoomedPng = await renderConfigured3dPng(wideBoard216x84CircuitJson, {
    cameraPreset: "top-center-angled",
    fit: true,
    zoom: 1.04,
  })
  const zoomedBounds = await measureOpaqueBounds(zoomedPng)
  expect(zoomedBounds.occupiedWidth).toBeGreaterThan(
    fitted800Bounds.occupiedWidth,
  )
}, 60_000)
