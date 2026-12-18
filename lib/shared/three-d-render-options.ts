import { CAMERA_PRESET_NAMES, type CameraPreset } from "circuit-json-to-3d-png"
import { type Command, InvalidArgumentError } from "commander"
import type { ThreeDRenderSettings } from "./render-3d-png"

export type ThreeDRenderCliOptions = {
  cameraPreset?: string
  width?: number | string
  height?: number | string
  supersampling?: number
  scale?: number
  zoom?: number
  fit?: boolean
}

export function parsePositiveIntOption(
  rawValue: number | string,
  flagName: string,
): number {
  const text = typeof rawValue === "string" ? rawValue.trim() : String(rawValue)
  const parsed = Number(text)
  if (!text || !Number.isSafeInteger(parsed) || parsed < 1) {
    throw new InvalidArgumentError(`${flagName} must be a positive integer.`)
  }
  return parsed
}

export function parsePositiveNumberOption(
  rawValue: number | string,
  flagName: string,
): number {
  const text = typeof rawValue === "string" ? rawValue.trim() : String(rawValue)
  const parsed = Number(text)
  if (!text || !Number.isFinite(parsed) || parsed <= 0) {
    throw new InvalidArgumentError(`${flagName} must be a positive number.`)
  }
  return parsed
}

export function addThreeDRenderOptions(
  command: Command,
  {
    includeDimensions = false,
    includeCameraPreset = false,
  }: {
    includeDimensions?: boolean
    includeCameraPreset?: boolean
  } = {},
): Command {
  let configured = command

  if (includeCameraPreset) {
    configured = configured.option(
      "--camera-preset <preset>",
      `Camera angle preset for 3D renders. Valid presets: ${CAMERA_PRESET_NAMES.join(", ")}`,
    )
  }

  if (includeDimensions) {
    configured = configured
      .option(
        "--width <pixels>",
        "3D PNG width in pixels (default: 800)",
        (value: string) => parsePositiveIntOption(value, "--width"),
      )
      .option(
        "--height <pixels>",
        "3D PNG height in pixels (default: 600)",
        (value: string) => parsePositiveIntOption(value, "--height"),
      )
  }

  return configured
    .option(
      "--supersampling <factor>",
      "3D supersampling anti-aliasing factor, a positive integer (default: 1)",
      (value: string) => parsePositiveIntOption(value, "--supersampling"),
    )
    .option(
      "--scale <factor>",
      "Alias for --supersampling (e.g. --scale 2)",
      (value: string) => parsePositiveIntOption(value, "--scale"),
    )
    .option(
      "--zoom <factor>",
      "3D camera zoom multiplier (> 1 zooms in, < 1 zooms out)",
      (value: string) => parsePositiveNumberOption(value, "--zoom"),
    )
    .option(
      "--fit",
      "Frame the 3D camera tightly to the board and components at the output aspect ratio",
    )
}

export function hasThreeDOnlyCliOptions(
  options: ThreeDRenderCliOptions,
  { includeCameraPreset = false }: { includeCameraPreset?: boolean } = {},
): boolean {
  return Boolean(
    options.supersampling !== undefined ||
      options.scale !== undefined ||
      options.zoom !== undefined ||
      options.fit ||
      (includeCameraPreset && options.cameraPreset !== undefined),
  )
}

export function getThreeDRenderSettings(
  options: ThreeDRenderCliOptions,
  {
    includeDimensions = true,
    includeCameraPreset = true,
  }: {
    includeDimensions?: boolean
    includeCameraPreset?: boolean
  } = {},
): ThreeDRenderSettings {
  let cameraPreset: CameraPreset | undefined
  if (includeCameraPreset && options.cameraPreset !== undefined) {
    if (!CAMERA_PRESET_NAMES.includes(options.cameraPreset as CameraPreset)) {
      throw new Error(
        `Unknown camera preset "${options.cameraPreset}". Valid presets: ${CAMERA_PRESET_NAMES.join(", ")}`,
      )
    }
    cameraPreset = options.cameraPreset as CameraPreset
  }

  if (
    options.supersampling !== undefined &&
    options.scale !== undefined &&
    options.supersampling !== options.scale
  ) {
    throw new Error(
      "Cannot specify different values for --supersampling and --scale.",
    )
  }
  const supersampling = options.supersampling ?? options.scale

  const width =
    includeDimensions && options.width !== undefined
      ? parsePositiveIntOption(options.width, "--width")
      : undefined
  const height =
    includeDimensions && options.height !== undefined
      ? parsePositiveIntOption(options.height, "--height")
      : undefined

  const zoom =
    options.zoom !== undefined
      ? parsePositiveNumberOption(options.zoom, "--zoom")
      : undefined

  return {
    ...(cameraPreset ? { cameraPreset } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(supersampling !== undefined ? { supersampling } : {}),
    ...(zoom !== undefined ? { zoom } : {}),
    ...(options.fit ? { fit: true } : {}),
  }
}
