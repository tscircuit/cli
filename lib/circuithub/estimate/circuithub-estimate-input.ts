import type {
  AnyCircuitElement,
  CadComponent,
  PcbBoard,
  PcbComponent,
  PcbPlatedHole,
  PcbSmtPad,
} from "circuit-json"

/** One part CircuitHub would buy and place. */
export interface CircuithubEstimatePart {
  /** Reference designator, e.g. "R1". */
  ref: string
  /** tscircuit component type, e.g. "simple_resistor" or "simple_chip". */
  ftype: string
  manufacturerPartNumber?: string
  /**
   * The footprint it is placed with, e.g. "res0402", when the circuit names
   * one. Parts without a part number are only one BOM line when their
   * packages match.
   */
  package?: string
  /** Ohms for resistors, farads for capacitors, henries for inductors. */
  value?: number
  /** Maximum volts for a capacitor or amps for an inductor, when specified. */
  rating?: number
  side: "top" | "bottom"
  /** Surface-mount pads plus plated holes. */
  padCount: number
  /** The footprint's bounding box, mm. */
  widthMm: number
  heightMm: number
  /** Has plated holes (through-hole or hybrid part). */
  throughHole: boolean
  /** Shortest side of its smallest surface-mount pad, mm. */
  minPadMm?: number
}

export interface CircuithubEstimateInput {
  board: { widthMm: number; heightMm: number; layers: number }
  parts: CircuithubEstimatePart[]
}

type SourceComponent = Extract<AnyCircuitElement, { type: "source_component" }>

/** Test points and bare pads are not bought or placed. */
const NOT_ASSEMBLED_FTYPES = new Set(["simple_test_point"])

const isPcbBoard = (element: AnyCircuitElement): element is PcbBoard =>
  element.type === "pcb_board"
const isPcbComponent = (element: AnyCircuitElement): element is PcbComponent =>
  element.type === "pcb_component"
const isSourceComponent = (
  element: AnyCircuitElement,
): element is SourceComponent => element.type === "source_component"
const isSmtPad = (element: AnyCircuitElement): element is PcbSmtPad =>
  element.type === "pcb_smtpad"
const isPlatedHole = (element: AnyCircuitElement): element is PcbPlatedHole =>
  element.type === "pcb_plated_hole"
const isCadComponent = (element: AnyCircuitElement): element is CadComponent =>
  element.type === "cad_component"

/** Group elements by the PCB component they belong to. */
const byPcbComponent = <T extends { pcb_component_id?: string }>(
  elements: T[],
) => {
  const groups = new Map<string, T[]>()
  for (const element of elements) {
    if (!element.pcb_component_id) continue
    groups.set(element.pcb_component_id, [
      ...(groups.get(element.pcb_component_id) ?? []),
      element,
    ])
  }
  return groups
}

/** The pad's narrowest copper dimension, mm (none for polygon pads). */
const padMinSize = (pad: PcbSmtPad): number | undefined => {
  if (pad.shape === "circle") return pad.radius * 2
  if ("width" in pad && "height" in pad) return Math.min(pad.width, pad.height)
  return undefined
}

const sourceValue = (source: SourceComponent): number | undefined => {
  if ("resistance" in source && typeof source.resistance === "number") {
    return source.resistance
  }
  if ("capacitance" in source && typeof source.capacitance === "number") {
    return source.capacitance
  }
  if ("inductance" in source && typeof source.inductance === "number") {
    return source.inductance
  }
  return undefined
}

const sourceRating = (source: SourceComponent): number | undefined => {
  if (source.ftype === "simple_capacitor" && "max_voltage_rating" in source) {
    return source.max_voltage_rating
  }
  if (source.ftype === "simple_inductor" && "max_current_rating" in source) {
    return source.max_current_rating
  }
  return undefined
}

const boardSize = (board: PcbBoard) => {
  if (board.width !== undefined && board.height !== undefined) {
    return { widthMm: board.width, heightMm: board.height }
  }
  const xs = board.outline?.map((point) => point.x) ?? []
  const ys = board.outline?.map((point) => point.y) ?? []
  return xs.length > 0
    ? {
        widthMm: Math.max(...xs) - Math.min(...xs),
        heightMm: Math.max(...ys) - Math.min(...ys),
      }
    : { widthMm: 0, heightMm: 0 }
}

/**
 * Reduce circuit JSON to what the estimate needs: the board and the parts
 * CircuitHub would assemble. A part is placed when it has a part number, or
 * copper to solder (surface-mount pads or plated holes), so a pin header with
 * no part number counts. Left out: do-not-place parts, test points, and
 * footprints that are only unplated holes (mounting holes). Standalone holes
 * and plated holes on the board belong to no component.
 */
export const getCircuithubEstimateInput = (
  circuitJson: AnyCircuitElement[],
): CircuithubEstimateInput => {
  const board = circuitJson.find(isPcbBoard)
  if (!board) throw new Error("The circuit has no PCB board to estimate.")

  const sourceById = new Map(
    circuitJson
      .filter(isSourceComponent)
      .map((source) => [source.source_component_id, source]),
  )
  const padsByComponent = byPcbComponent(circuitJson.filter(isSmtPad))
  const holesByComponent = byPcbComponent(circuitJson.filter(isPlatedHole))
  const packageByComponent = new Map(
    circuitJson
      .filter(isCadComponent)
      .flatMap((cad) =>
        cad.pcb_component_id && cad.footprinter_string
          ? [[cad.pcb_component_id, cad.footprinter_string] as const]
          : [],
      ),
  )

  const parts: CircuithubEstimatePart[] = []
  for (const component of circuitJson.filter(isPcbComponent)) {
    if (component.do_not_place) continue
    const source = sourceById.get(component.source_component_id)
    if (!source || NOT_ASSEMBLED_FTYPES.has(source.ftype ?? "")) continue
    const pads = padsByComponent.get(component.pcb_component_id) ?? []
    const holes = holesByComponent.get(component.pcb_component_id) ?? []
    const mpn = source.manufacturer_part_number || undefined
    if (!mpn && pads.length === 0 && holes.length === 0) continue
    const padSizes = pads
      .map(padMinSize)
      .filter(
        (size): size is number =>
          size !== undefined && Number.isFinite(size) && size > 0,
      )
    parts.push({
      ref: source.name,
      ftype: source.ftype ?? "simple_chip",
      manufacturerPartNumber: mpn,
      package: packageByComponent.get(component.pcb_component_id),
      value: sourceValue(source),
      rating: sourceRating(source),
      side: component.layer === "bottom" ? "bottom" : "top",
      padCount: pads.length + holes.length,
      widthMm: component.width,
      heightMm: component.height,
      throughHole: holes.length > 0,
      minPadMm: padSizes.length > 0 ? Math.min(...padSizes) : undefined,
    })
  }

  return {
    board: { ...boardSize(board), layers: board.num_layers ?? 2 },
    parts,
  }
}
