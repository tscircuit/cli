import { type Command, InvalidArgumentError } from "commander"
import type { PcbSnapshotSettings } from "lib/project-config/project-config-schema"

export type PcbViewport = {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export const DEFAULT_PCB_FOCUS_PADDING_MM = 2

export type PcbRenderCliOptions = {
  focus?: string
  padding?: number
  viewport?: PcbViewport
  pxPerMm?: number
  width?: number | string
  height?: number | string
  showPinNumbers?: boolean
  highlightComponent?: string[]
}

export function parsePcbViewport(rawValue: string): PcbViewport {
  const parts = rawValue.split(",").map((part) => part.trim())
  if (parts.length !== 4 || parts.some((part) => part.length === 0)) {
    throw new InvalidArgumentError(
      'Viewport must be "minX,minY,maxX,maxY" in millimeters.',
    )
  }

  const [minX, minY, maxX, maxY] = parts.map(Number) as [
    number,
    number,
    number,
    number,
  ]
  if (![minX, minY, maxX, maxY].every(Number.isFinite)) {
    throw new InvalidArgumentError(
      'Viewport must be "minX,minY,maxX,maxY" with finite numbers in millimeters.',
    )
  }
  if (maxX <= minX || maxY <= minY) {
    throw new InvalidArgumentError(
      "Viewport requires maxX > minX and maxY > minY.",
    )
  }

  return { minX, minY, maxX, maxY }
}

export function parsePositivePixelDimension(
  rawValue: number | string,
  flagName: "--width" | "--height",
): number {
  const text = typeof rawValue === "string" ? rawValue.trim() : String(rawValue)
  const parsed = Number(text)
  if (!text || !Number.isSafeInteger(parsed) || parsed < 1) {
    throw new InvalidArgumentError(`${flagName} must be a positive integer.`)
  }
  return parsed
}

export function addPcbRenderOptions(
  command: Command,
  { includeDimensions = false }: { includeDimensions?: boolean } = {},
): Command {
  let configured = command
    .option(
      "--focus <component>",
      "Crop PCB render around a named component or PCB component ID",
      (value: string) => {
        const trimmed = value.trim()
        if (!trimmed) {
          throw new InvalidArgumentError(
            "--focus requires a non-empty component name.",
          )
        }
        return trimmed
      },
    )
    .option(
      "--padding <mm>",
      `Padding in mm around a --focus component (default: ${DEFAULT_PCB_FOCUS_PADDING_MM})`,
      (value: string) => {
        const padding = Number(value)
        if (!value.trim() || !Number.isFinite(padding) || padding < 0) {
          throw new InvalidArgumentError(
            "--padding must be a non-negative number in millimeters.",
          )
        }
        return padding
      },
    )
    .option(
      "--viewport <minX,minY,maxX,maxY>",
      "Crop PCB render to board region minX,minY,maxX,maxY in mm",
      parsePcbViewport,
    )
    .option(
      "--px-per-mm <number>",
      "PCB render resolution in pixels per millimeter",
      (value: string) => {
        const pxPerMm = Number(value)
        if (!value.trim() || !Number.isFinite(pxPerMm) || pxPerMm <= 0) {
          throw new InvalidArgumentError(
            "--px-per-mm must be a positive number.",
          )
        }
        return pxPerMm
      },
    )
    .option("--show-pin-numbers", "Show pin numbers inside PCB pads")
    .option(
      "--highlight-component <name>",
      "Highlight a PCB component by name or ID (repeatable)",
      (value: string, previous: string[]) => {
        const trimmed = value.trim()
        if (!trimmed) {
          throw new InvalidArgumentError(
            "--highlight-component requires a non-empty component name.",
          )
        }
        return [...previous, trimmed]
      },
      [],
    )

  if (includeDimensions) {
    configured = configured
      .option(
        "--width <pixels>",
        "PCB output image width in pixels",
        (value: string) => parsePositivePixelDimension(value, "--width"),
      )
      .option(
        "--height <pixels>",
        "PCB output image height in pixels",
        (value: string) => parsePositivePixelDimension(value, "--height"),
      )
  }

  return configured
}

export function hasPcbRenderCliOptions(
  options: PcbRenderCliOptions,
  { includeDimensions = false }: { includeDimensions?: boolean } = {},
): boolean {
  return Boolean(
    options.focus !== undefined ||
      options.padding !== undefined ||
      options.viewport !== undefined ||
      options.pxPerMm !== undefined ||
      options.showPinNumbers ||
      options.highlightComponent?.length ||
      (includeDimensions &&
        (options.width !== undefined || options.height !== undefined)),
  )
}

export function getPcbRenderSettings(
  options: PcbRenderCliOptions,
  { includeDimensions = true }: { includeDimensions?: boolean } = {},
): PcbSnapshotSettings {
  if (options.focus && options.viewport) {
    throw new Error("--focus and --viewport cannot be used together.")
  }
  if (options.padding !== undefined && !options.focus) {
    throw new Error("--padding requires --focus.")
  }

  const width =
    includeDimensions && options.width !== undefined
      ? parsePositivePixelDimension(options.width, "--width")
      : undefined
  const height =
    includeDimensions && options.height !== undefined
      ? parsePositivePixelDimension(options.height, "--height")
      : undefined

  if (
    options.pxPerMm !== undefined &&
    (width !== undefined || height !== undefined)
  ) {
    throw new Error("--px-per-mm cannot be combined with --width or --height.")
  }

  return {
    ...(options.focus ? { focus: options.focus } : {}),
    ...(options.padding !== undefined ? { padding: options.padding } : {}),
    ...(options.viewport ? { viewport: options.viewport } : {}),
    ...(options.pxPerMm !== undefined ? { pxPerMm: options.pxPerMm } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(options.showPinNumbers ? { showPinNumbers: true } : {}),
    ...(options.highlightComponent?.length
      ? { highlightComponents: options.highlightComponent }
      : {}),
  }
}
