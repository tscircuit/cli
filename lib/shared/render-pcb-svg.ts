import type { AnyCircuitElement, PcbComponent } from "circuit-json"
import { getFullConnectivityMapFromCircuitJson } from "circuit-json-to-connectivity-map"
import {
  type PcbSvgOptions,
  convertCircuitJsonToPcbSvg as renderSvg,
} from "circuit-to-svg"
import type { PcbSnapshotSettings } from "lib/project-config/project-config-schema"
import {
  DEFAULT_PCB_FOCUS_PADDING_MM,
  type PcbViewport,
} from "./pcb-render-options"

type SourceComponent = Extract<AnyCircuitElement, { type: "source_component" }>

const copperTypes = new Set([
  "pcb_trace",
  "pcb_smtpad",
  "pcb_via",
  "pcb_plated_hole",
  "pcb_copper_pour",
  "pcb_copper_text",
])

const normalizeComponentSelector = (name: string): string =>
  name.trim().replace(/^\./, "")

const toFiniteNumber = (value: unknown): number | undefined => {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim()) {
    const parsed = Number.parseFloat(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

const addPointToBounds = (bounds: PcbViewport, x: unknown, y: unknown) => {
  const nx = toFiniteNumber(x)
  const ny = toFiniteNumber(y)
  if (nx === undefined || ny === undefined) return
  bounds.minX = Math.min(bounds.minX, nx)
  bounds.minY = Math.min(bounds.minY, ny)
  bounds.maxX = Math.max(bounds.maxX, nx)
  bounds.maxY = Math.max(bounds.maxY, ny)
}

const addRectToBounds = (
  bounds: PcbViewport,
  center: { x?: unknown; y?: unknown } | undefined,
  width: unknown,
  height: unknown,
  rotationDeg: unknown = 0,
) => {
  if (!center) return
  const cx = toFiniteNumber(center.x)
  const cy = toFiniteNumber(center.y)
  const w = toFiniteNumber(width) ?? 0
  const h = toFiniteNumber(height) ?? 0
  if (cx === undefined || cy === undefined) return

  const rot = ((toFiniteNumber(rotationDeg) ?? 0) * Math.PI) / 180
  const halfW =
    Math.abs(Math.cos(rot)) * (w / 2) + Math.abs(Math.sin(rot)) * (h / 2)
  const halfH =
    Math.abs(Math.sin(rot)) * (w / 2) + Math.abs(Math.cos(rot)) * (h / 2)

  addPointToBounds(bounds, cx - halfW, cy - halfH)
  addPointToBounds(bounds, cx + halfW, cy + halfH)
}

const addElementToBounds = (
  bounds: PcbViewport,
  element: AnyCircuitElement,
) => {
  const rec = element as unknown as Record<string, any>
  switch (element.type) {
    case "pcb_board":
    case "pcb_panel": {
      if (Array.isArray(rec.outline) && rec.outline.length >= 3) {
        for (const pt of rec.outline) addPointToBounds(bounds, pt?.x, pt?.y)
      } else {
        addRectToBounds(bounds, rec.center, rec.width, rec.height)
      }
      break
    }
    case "pcb_component": {
      addRectToBounds(bounds, rec.center, rec.width, rec.height, rec.rotation)
      break
    }
    case "pcb_smtpad": {
      if (rec.shape === "circle") {
        const d = (toFiniteNumber(rec.radius) ?? 0) * 2
        addRectToBounds(bounds, { x: rec.x, y: rec.y }, d, d)
      } else if (rec.shape === "polygon" && Array.isArray(rec.points)) {
        for (const pt of rec.points) addPointToBounds(bounds, pt?.x, pt?.y)
      } else {
        addRectToBounds(
          bounds,
          { x: rec.x, y: rec.y },
          rec.width,
          rec.height,
          rec.ccw_rotation,
        )
      }
      break
    }
    case "pcb_plated_hole": {
      if (rec.shape === "circle") {
        const d =
          toFiniteNumber(rec.outer_diameter) ??
          toFiniteNumber(rec.hole_diameter) ??
          0
        addRectToBounds(bounds, { x: rec.x, y: rec.y }, d, d)
      } else if (rec.shape === "oval" || rec.shape === "pill") {
        addRectToBounds(
          bounds,
          { x: rec.x, y: rec.y },
          rec.outer_width,
          rec.outer_height,
          rec.ccw_rotation,
        )
      } else {
        addRectToBounds(
          bounds,
          { x: rec.x, y: rec.y },
          rec.rect_pad_width ?? rec.outer_width ?? rec.hole_diameter,
          rec.rect_pad_height ?? rec.outer_height ?? rec.hole_diameter,
          rec.rect_ccw_rotation ?? rec.ccw_rotation,
        )
      }
      break
    }
    case "pcb_hole":
    case "pcb_via": {
      const d =
        toFiniteNumber(rec.outer_diameter) ??
        toFiniteNumber(rec.hole_diameter) ??
        toFiniteNumber(rec.hole_width) ??
        0
      addRectToBounds(bounds, { x: rec.x, y: rec.y }, d, d)
      break
    }
    case "pcb_trace": {
      if (Array.isArray(rec.route)) {
        for (const pt of rec.route) {
          const half =
            (toFiniteNumber(pt?.width) ??
              toFiniteNumber(pt?.outer_diameter) ??
              0) / 2
          addRectToBounds(bounds, { x: pt?.x, y: pt?.y }, half * 2, half * 2)
        }
      }
      break
    }
    case "pcb_courtyard_rect":
    case "pcb_courtyard_pill":
    case "pcb_silkscreen_rect":
    case "pcb_silkscreen_pill":
    case "pcb_note_rect":
    case "pcb_fabrication_note_rect": {
      addRectToBounds(
        bounds,
        rec.center,
        rec.width,
        rec.height,
        rec.ccw_rotation,
      )
      break
    }
    case "pcb_courtyard_circle":
    case "pcb_silkscreen_circle": {
      const d = (toFiniteNumber(rec.radius) ?? 0) * 2
      addRectToBounds(bounds, rec.center, d, d)
      break
    }
    case "pcb_courtyard_outline":
    case "pcb_courtyard_polygon": {
      const pts = Array.isArray(rec.outline) ? rec.outline : rec.points
      if (Array.isArray(pts)) {
        for (const pt of pts) addPointToBounds(bounds, pt?.x, pt?.y)
      }
      break
    }
    default: {
      if (Array.isArray(rec.route)) {
        for (const pt of rec.route) addPointToBounds(bounds, pt?.x, pt?.y)
      } else if (Array.isArray(rec.points)) {
        for (const pt of rec.points) addPointToBounds(bounds, pt?.x, pt?.y)
      } else if (rec.anchor_position) {
        addPointToBounds(bounds, rec.anchor_position.x, rec.anchor_position.y)
      } else if (
        rec.x1 !== undefined &&
        rec.y1 !== undefined &&
        rec.x2 !== undefined &&
        rec.y2 !== undefined
      ) {
        addPointToBounds(bounds, rec.x1, rec.y1)
        addPointToBounds(bounds, rec.x2, rec.y2)
      }
      break
    }
  }
}

const createEmptyBounds = (): PcbViewport => ({
  minX: Number.POSITIVE_INFINITY,
  minY: Number.POSITIVE_INFINITY,
  maxX: Number.NEGATIVE_INFINITY,
  maxY: Number.NEGATIVE_INFINITY,
})

const hasFiniteBounds = (bounds: PcbViewport): boolean =>
  Number.isFinite(bounds.minX) &&
  Number.isFinite(bounds.minY) &&
  Number.isFinite(bounds.maxX) &&
  Number.isFinite(bounds.maxY)

export function getPcbComponentBounds(
  elements: AnyCircuitElement[],
  requestedName: string,
): PcbViewport & { label: string; pcbComponentId: string } {
  const selector = normalizeComponentSelector(requestedName)
  const sourceComponents = elements.filter(
    (element): element is SourceComponent =>
      element.type === "source_component",
  )
  const sourceNameById = new Map<string, string>()
  for (const sc of sourceComponents) {
    if (typeof sc.name === "string" && sc.name.trim()) {
      sourceNameById.set(sc.source_component_id, sc.name.trim())
    }
  }

  const matchingSourceIds = new Set(
    sourceComponents
      .filter(
        (sc) =>
          typeof sc.name === "string" &&
          normalizeComponentSelector(sc.name) === selector,
      )
      .map((sc) => sc.source_component_id),
  )

  let matchingPcbComponents = elements.filter(
    (element): element is PcbComponent =>
      element.type === "pcb_component" &&
      typeof element.source_component_id === "string" &&
      matchingSourceIds.has(element.source_component_id),
  )

  if (matchingPcbComponents.length === 0) {
    matchingPcbComponents = elements.filter(
      (element): element is PcbComponent =>
        element.type === "pcb_component" &&
        element.pcb_component_id === selector,
    )
  }

  if (matchingPcbComponents.length === 0) {
    const pcbSourceIds = new Set(
      elements
        .filter(
          (element): element is PcbComponent =>
            element.type === "pcb_component",
        )
        .map((pc) => pc.source_component_id)
        .filter((id): id is string => typeof id === "string"),
    )
    const availableNames = [
      ...new Set(
        sourceComponents
          .filter(
            (sc) =>
              pcbSourceIds.has(sc.source_component_id) &&
              typeof sc.name === "string" &&
              sc.name.trim().length > 0,
          )
          .map((sc) => sc.name.trim()),
      ),
    ].sort((a, b) => a.localeCompare(b))

    const availableSuffix =
      availableNames.length > 0
        ? ` Available PCB components: ${availableNames.join(", ")}.`
        : ""

    throw new Error(
      `PCB component "${requestedName}" was not found.${availableSuffix}`,
    )
  }

  if (matchingPcbComponents.length > 1) {
    throw new Error(
      `PCB component name "${requestedName}" is ambiguous (${matchingPcbComponents.length} matches).`,
    )
  }

  const pcbComponent = matchingPcbComponents[0]!
  const bounds = createEmptyBounds()
  addElementToBounds(bounds, pcbComponent)

  for (const element of elements) {
    const rec = element as unknown as Record<string, unknown>
    if (rec.pcb_component_id !== pcbComponent.pcb_component_id) continue
    if (
      element.type === "pcb_smtpad" ||
      element.type === "pcb_plated_hole" ||
      element.type === "pcb_hole" ||
      element.type.startsWith("pcb_courtyard_")
    ) {
      addElementToBounds(bounds, element)
    }
  }

  if (!hasFiniteBounds(bounds)) {
    const cx = toFiniteNumber(pcbComponent.center?.x) ?? 0
    const cy = toFiniteNumber(pcbComponent.center?.y) ?? 0
    bounds.minX = cx - 0.5
    bounds.minY = cy - 0.5
    bounds.maxX = cx + 0.5
    bounds.maxY = cy + 0.5
  }

  const label =
    (pcbComponent.source_component_id
      ? sourceNameById.get(pcbComponent.source_component_id)
      : undefined) ?? selector

  return {
    ...bounds,
    label,
    pcbComponentId: pcbComponent.pcb_component_id,
  }
}

export function getPcbComponentViewport(
  elements: AnyCircuitElement[],
  componentName: string,
  padding = DEFAULT_PCB_FOCUS_PADDING_MM,
): PcbViewport {
  if (!Number.isFinite(padding) || padding < 0) {
    throw new Error("--padding must be a non-negative number in millimeters.")
  }

  const bounds = getPcbComponentBounds(elements, componentName)
  let minX = bounds.minX - padding
  let minY = bounds.minY - padding
  let maxX = bounds.maxX + padding
  let maxY = bounds.maxY + padding

  if (maxX <= minX) {
    minX -= 0.05
    maxX += 0.05
  }
  if (maxY <= minY) {
    minY -= 0.05
    maxY += 0.05
  }

  return { minX, minY, maxX, maxY }
}

function getPcbWorldRenderBox(
  elements: AnyCircuitElement[],
  options: {
    viewport?: PcbViewport
    xRayActive: boolean
    showCourtyards?: boolean
    showFabricationNotes?: boolean
    drawPaddingOutsideBoard?: boolean
  },
): {
  boundsMinX: number
  boundsMinY: number
  boundsMaxX: number
  boundsMaxY: number
  outerPadding: number
  spanX: number
  spanY: number
} {
  if (options.viewport) {
    const { minX, minY, maxX, maxY } = options.viewport
    return {
      boundsMinX: minX,
      boundsMinY: minY,
      boundsMaxX: maxX,
      boundsMaxY: maxY,
      outerPadding: 0,
      spanX: Math.max(1e-6, maxX - minX),
      spanY: Math.max(1e-6, maxY - minY),
    }
  }

  const drawPaddingOutsideBoard =
    !options.xRayActive && (options.drawPaddingOutsideBoard ?? true)
  const outerPadding = drawPaddingOutsideBoard ? 1 : 0

  const panelBounds = createEmptyBounds()
  const boardBounds = createEmptyBounds()
  const allBounds = createEmptyBounds()

  for (const element of elements) {
    if (
      options.showFabricationNotes === false &&
      element.type.startsWith("pcb_fabrication_note_")
    ) {
      continue
    }
    if (element.type.startsWith("pcb_courtyard_") && !options.showCourtyards) {
      continue
    }
    if (element.type === "pcb_panel") {
      addElementToBounds(panelBounds, element)
      addElementToBounds(allBounds, element)
      continue
    }
    if (element.type === "pcb_board") {
      addElementToBounds(boardBounds, element)
      addElementToBounds(allBounds, element)
      continue
    }
    if (element.type.startsWith("pcb_")) {
      addElementToBounds(allBounds, element)
    }
  }

  const chosen = hasFiniteBounds(panelBounds)
    ? panelBounds
    : !drawPaddingOutsideBoard && hasFiniteBounds(boardBounds)
      ? boardBounds
      : hasFiniteBounds(allBounds)
        ? allBounds
        : { minX: -10, minY: -7.5, maxX: 10, maxY: 7.5 }

  return {
    boundsMinX: chosen.minX,
    boundsMinY: chosen.minY,
    boundsMaxX: chosen.maxX,
    boundsMaxY: chosen.maxY,
    outerPadding,
    spanX: Math.max(1e-6, chosen.maxX - chosen.minX + 2 * outerPadding),
    spanY: Math.max(1e-6, chosen.maxY - chosen.minY + 2 * outerPadding),
  }
}

const escapeXml = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

function injectComponentHighlightOverlays(
  svg: string,
  highlights: ReadonlyArray<{
    minX: number
    minY: number
    maxX: number
    maxY: number
    label: string
  }>,
  worldBox: ReturnType<typeof getPcbWorldRenderBox>,
  svgWidth: number,
  svgHeight: number,
): string {
  // If circuit-to-svg emitted an exact pcb-boundary rect, use it to anchor
  // full-board scale/offset with zero drift from text-width heuristics.
  let scaleFactor = Math.min(
    svgWidth / worldBox.spanX,
    svgHeight / worldBox.spanY,
  )
  let toSvgX = (x: number) => {
    const offsetX = (svgWidth - worldBox.spanX * scaleFactor) / 2
    return (
      offsetX + (x - worldBox.boundsMinX + worldBox.outerPadding) * scaleFactor
    )
  }
  let toSvgY = (y: number) => {
    const offsetY = (svgHeight - worldBox.spanY * scaleFactor) / 2
    return (
      svgHeight -
      offsetY -
      (y - worldBox.boundsMinY + worldBox.outerPadding) * scaleFactor
    )
  }

  if (!worldBox.outerPadding) {
    // Viewport or X-Ray mode: worldBox is already exact with 0 outerPadding.
  } else {
    const boundaryMatch = svg.match(
      /<rect[^>]*class="pcb-boundary"[^>]*x="([^"]+)"[^>]*y="([^"]+)"[^>]*width="([^"]+)"[^>]*height="([^"]+)"/,
    )
    if (boundaryMatch) {
      const bx = Number(boundaryMatch[1])
      const by = Number(boundaryMatch[2])
      const bw = Number(boundaryMatch[3])
      const bh = Number(boundaryMatch[4])
      const rawW = worldBox.boundsMaxX - worldBox.boundsMinX
      const rawH = worldBox.boundsMaxY - worldBox.boundsMinY
      if (
        [bx, by, bw, bh].every(Number.isFinite) &&
        bw > 0 &&
        bh > 0 &&
        rawW > 0 &&
        rawH > 0
      ) {
        const sx = bw / rawW
        const sy = bh / rawH
        scaleFactor = (sx + sy) / 2
        toSvgX = (x: number) => bx + (x - worldBox.boundsMinX) * sx
        toSvgY = (y: number) => by + bh - (y - worldBox.boundsMinY) * sy
      }
    }
  }

  const minCanvasDim = Math.min(svgWidth, svgHeight)
  const strokeWidth = Math.max(1.5, Math.min(4, minCanvasDim * 0.0025))
  const fontSize = Math.max(11, Math.min(24, minCanvasDim * 0.022))
  const marginMm = 0.35

  const overlayGroups = highlights
    .map((item) => {
      const x1 = toSvgX(item.minX - marginMm)
      const x2 = toSvgX(item.maxX + marginMm)
      const y1 = toSvgY(item.maxY + marginMm)
      const y2 = toSvgY(item.minY - marginMm)
      const left = Math.min(x1, x2)
      const top = Math.min(y1, y2)
      const rectW = Math.max(2, Math.abs(x2 - x1))
      const rectH = Math.max(2, Math.abs(y2 - y1))
      const labelY = Math.max(fontSize + 2, top - strokeWidth * 2)
      const escapedLabel = escapeXml(item.label)
      const dash = `${(strokeWidth * 3).toFixed(1)},${(strokeWidth * 2).toFixed(1)}`

      return `<g class="pcb-highlight-component" data-type="pcb_highlight_component" data-highlight-component="${escapedLabel}" data-pcb-layer="overlay"><rect x="${left.toFixed(2)}" y="${top.toFixed(2)}" width="${rectW.toFixed(2)}" height="${rectH.toFixed(2)}" fill="rgba(0, 229, 255, 0.10)" stroke="#00e5ff" stroke-width="${strokeWidth.toFixed(2)}" stroke-dasharray="${dash}"/><text x="${left.toFixed(2)}" y="${labelY.toFixed(2)}" fill="#00e5ff" font-family="Arial, sans-serif" font-size="${fontSize.toFixed(2)}" font-weight="700">${escapedLabel}</text></g>`
    })
    .join("")

  const closeTagIndex = svg.lastIndexOf("</svg>")
  if (closeTagIndex === -1) return svg
  return `${svg.slice(0, closeTagIndex)}${overlayGroups}${svg.slice(closeTagIndex)}`
}

export function resolveXRayElementIds(
  elements: AnyCircuitElement[],
  selectors: readonly string[],
): string[] {
  const map = getFullConnectivityMapFromCircuitJson(elements)
  const netOf = (element: AnyCircuitElement): string | undefined => {
    const record = element as unknown as Record<string, unknown>
    for (const key of [
      `${element.type}_id`,
      "pcb_port_id",
      "pcb_trace_id",
      "source_trace_id",
      "source_net_id",
    ]) {
      const id = record[key]
      if (typeof id === "string") {
        const net = map.getNetConnectedToId(id)
        if (net) return net
      }
    }
  }
  const nets = new Set<string>()
  for (const selector of selectors) {
    const direct = map.getNetConnectedToId(selector)
    const matches = new Set<string>()
    if (direct) matches.add(direct)
    else {
      for (const element of elements) {
        if (element.type !== "source_net" && element.type !== "source_trace")
          continue
        if (
          element.name?.trim() === selector ||
          (element.type === "source_trace" &&
            element.display_name?.trim() === selector)
        ) {
          const net = netOf(element)
          if (net) matches.add(net)
        }
      }
    }
    if (!matches.size)
      throw new Error(
        `No connected PCB net matches "${selector}". Use an exact net name, trace display name, or element ID.`,
      )
    if (matches.size > 1)
      throw new Error(
        `Net name "${selector}" is ambiguous. Use a source_net_id, source_trace_id, or PCB element ID.`,
      )
    nets.add([...matches][0]!)
  }
  const ids = elements
    .filter(
      (element) => copperTypes.has(element.type) && nets.has(netOf(element)!),
    )
    .map(
      (element) =>
        (element as unknown as Record<string, string>)[`${element.type}_id`]!,
    )
  if (selectors.length && !ids.length)
    throw new Error("The selected nets have no PCB copper to render.")
  return ids
}

export function convertCircuitJsonToPcbSvg(
  elements: AnyCircuitElement[],
  options: PcbSnapshotSettings & PcbSvgOptions = {},
): string {
  const {
    xRayNets,
    focus,
    padding,
    pxPerMm,
    highlightComponents,
    viewport,
    width,
    height,
    ...renderOptions
  } = options

  if (focus && viewport) {
    throw new Error("--focus and --viewport cannot be used together.")
  }
  if (padding !== undefined && !focus) {
    throw new Error("--padding requires --focus.")
  }
  if (pxPerMm !== undefined && (width !== undefined || height !== undefined)) {
    throw new Error("--px-per-mm cannot be combined with --width or --height.")
  }

  const effectiveViewport =
    viewport ??
    (focus ? getPcbComponentViewport(elements, focus, padding) : undefined)

  const resolvedHighlights = highlightComponents?.length
    ? highlightComponents.map((name) => getPcbComponentBounds(elements, name))
    : []

  const xRayElementIds = xRayNets?.length
    ? resolveXRayElementIds(elements, xRayNets)
    : renderOptions.xRayElementIds
  const xRayActive = Boolean(xRayElementIds?.length)

  const worldBox = getPcbWorldRenderBox(elements, {
    viewport: effectiveViewport,
    xRayActive,
    showCourtyards: renderOptions.showCourtyards,
    showFabricationNotes: renderOptions.showFabricationNotes,
    drawPaddingOutsideBoard: renderOptions.drawPaddingOutsideBoard,
  })

  let resolvedWidth = width
  let resolvedHeight = height

  if (pxPerMm !== undefined) {
    if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) {
      throw new Error("--px-per-mm must be a positive number.")
    }
    resolvedWidth = Math.max(1, Math.round(worldBox.spanX * pxPerMm))
    resolvedHeight = Math.max(1, Math.round(worldBox.spanY * pxPerMm))
  } else if (width !== undefined && height === undefined) {
    resolvedHeight = Math.max(
      1,
      Math.round(width * (worldBox.spanY / worldBox.spanX)),
    )
  } else if (height !== undefined && width === undefined) {
    resolvedWidth = Math.max(
      1,
      Math.round(height * (worldBox.spanX / worldBox.spanY)),
    )
  }

  const svg = renderSvg(elements, {
    ...renderOptions,
    ...(effectiveViewport ? { viewport: effectiveViewport } : {}),
    ...(resolvedWidth !== undefined ? { width: resolvedWidth } : {}),
    ...(resolvedHeight !== undefined ? { height: resolvedHeight } : {}),
    ...(xRayElementIds?.length ? { xRayElementIds } : {}),
  })

  if (!resolvedHighlights.length) return svg

  return injectComponentHighlightOverlays(
    svg,
    resolvedHighlights,
    worldBox,
    resolvedWidth ?? 800,
    resolvedHeight ?? 600,
  )
}
