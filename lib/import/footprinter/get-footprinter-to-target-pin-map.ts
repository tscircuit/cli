import type { AnyCircuitElement } from "circuit-json"

interface Pad {
  portHint?: string
  x: number
  y: number
}

const toNumber = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : 0

const normalizePortHint = (value: unknown) => {
  const hint = String(value ?? "").trim()
  const numericMatch = hint.match(/^(?:pin)?(\d+)$/i)
  return numericMatch ? `pin${numericMatch[1]}` : hint
}

const getPadCenter = (element: Record<string, unknown>) => {
  if (
    typeof element.x === "number" &&
    Number.isFinite(element.x) &&
    typeof element.y === "number" &&
    Number.isFinite(element.y)
  ) {
    return { x: element.x, y: element.y }
  }

  if (Array.isArray(element.points)) {
    const finitePoints = element.points.filter(
      (point): point is { x: number; y: number } =>
        Boolean(point) &&
        typeof point === "object" &&
        typeof (point as { x?: unknown }).x === "number" &&
        Number.isFinite((point as { x: number }).x) &&
        typeof (point as { y?: unknown }).y === "number" &&
        Number.isFinite((point as { y: number }).y),
    )
    if (finitePoints.length > 0) {
      const xs = finitePoints.map((point) => point.x)
      const ys = finitePoints.map((point) => point.y)
      return {
        x: (Math.min(...xs) + Math.max(...xs)) / 2,
        y: (Math.min(...ys) + Math.max(...ys)) / 2,
      }
    }
  }

  return { x: toNumber(element.x), y: toNumber(element.y) }
}

const extractPads = (circuitJson: readonly AnyCircuitElement[]): Pad[] =>
  circuitJson.flatMap((rawElement): Pad[] => {
    const element = rawElement as AnyCircuitElement & Record<string, unknown>
    if (element.type !== "pcb_smtpad" && element.type !== "pcb_plated_hole") {
      return []
    }

    const portHints = Array.isArray(element.port_hints)
      ? element.port_hints
      : []
    const firstPortHint = portHints
      .map((hint: unknown) => normalizePortHint(hint))
      .find((hint: string) => hint.length > 0)
    const center = getPadCenter(element)
    return [
      {
        portHint: firstPortHint,
        x: center.x,
        y: center.y,
      },
    ]
  })

const centerPads = (pads: Pad[]) => {
  const minX = Math.min(...pads.map((pad) => pad.x))
  const maxX = Math.max(...pads.map((pad) => pad.x))
  const minY = Math.min(...pads.map((pad) => pad.y))
  const maxY = Math.max(...pads.map((pad) => pad.y))
  const centerX = (minX + maxX) / 2
  const centerY = (minY + maxY) / 2

  return pads.map((pad) => ({
    ...pad,
    x: pad.x - centerX,
    y: pad.y - centerY,
  }))
}

export const getFootprinterToTargetPinMap = (
  targetCircuitJson: readonly AnyCircuitElement[],
  footprinterCircuitJson: readonly AnyCircuitElement[],
) => {
  const rawTargetPads = extractPads(targetCircuitJson)
  const rawFootprinterPads = extractPads(footprinterCircuitJson)
  if (
    rawTargetPads.length === 0 ||
    rawTargetPads.length !== rawFootprinterPads.length
  ) {
    return null
  }
  const targetPads = centerPads(rawTargetPads)
  const footprinterPads = centerPads(rawFootprinterPads)

  const availableTargetIndexes = new Set(targetPads.map((_, index) => index))
  const pinMap = new Map<string, string>()
  const mappedTargetHints = new Set<string>()

  for (const footprinterPad of footprinterPads) {
    let nearestTargetIndex = -1
    let nearestDistance = Number.POSITIVE_INFINITY

    for (const targetIndex of availableTargetIndexes) {
      const targetPad = targetPads[targetIndex]
      const distance = Math.hypot(
        footprinterPad.x - targetPad.x,
        footprinterPad.y - targetPad.y,
      )
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestTargetIndex = targetIndex
      }
    }

    if (nearestTargetIndex === -1) return null
    availableTargetIndexes.delete(nearestTargetIndex)
    const targetPad = targetPads[nearestTargetIndex]
    if (!footprinterPad.portHint || !targetPad.portHint) continue

    const existingTargetHint = pinMap.get(footprinterPad.portHint)
    if (existingTargetHint && existingTargetHint !== targetPad.portHint) {
      return null
    }

    pinMap.set(footprinterPad.portHint, targetPad.portHint)
    mappedTargetHints.add(targetPad.portHint)
  }

  const targetHints = new Set(
    targetPads.flatMap((pad) => (pad.portHint ? [pad.portHint] : [])),
  )
  if (
    [...targetHints].some((targetHint) => !mappedTargetHints.has(targetHint))
  ) {
    return null
  }

  return pinMap
}
