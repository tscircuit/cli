import type {
  AnyCircuitElement,
  CadComponent,
  PcbBoard,
  PcbComponent,
  PcbHole,
  PcbPlatedHole,
  PcbSmtPad,
  SourceSimpleCapacitor,
  SourceSimpleInductor,
  SourceSimplePinHeader,
  SourceSimpleResistor,
} from "circuit-json"

/**
 * Small typed Circuit JSON boards for the CircuitHub estimate's input tests:
 * only the elements the estimate reads, each checked against circuit-json's
 * types here and its schema in the tests.
 */

type Side = "top" | "bottom"

export const board = (): PcbBoard => ({
  type: "pcb_board",
  pcb_board_id: "pcb_board_0",
  center: { x: 0, y: 0 },
  width: 30,
  height: 20,
  thickness: 1.6,
  num_layers: 2,
  material: "fr4",
})

const pcbComponent = (
  id: string,
  { side, width, height }: { side: Side; width: number; height: number },
): PcbComponent => ({
  type: "pcb_component",
  pcb_component_id: `pcb_${id}`,
  source_component_id: `source_${id}`,
  center: { x: 0, y: 0 },
  layer: side,
  rotation: 0,
  width,
  height,
  obstructs_within_bounds: true,
})

const smtPad = (id: string, index: number, side: Side): PcbSmtPad => ({
  type: "pcb_smtpad",
  pcb_smtpad_id: `pcb_smtpad_${id}_${index}`,
  pcb_component_id: `pcb_${id}`,
  shape: "rect",
  x: index,
  y: 0,
  width: 0.6,
  height: 0.5,
  layer: side,
})

const cadComponent = (id: string, footprint: string): CadComponent => ({
  type: "cad_component",
  cad_component_id: `cad_${id}`,
  pcb_component_id: `pcb_${id}`,
  source_component_id: `source_${id}`,
  position: { x: 0, y: 0, z: 0 },
  footprinter_string: footprint,
  model_object_fit: "contain_within_bounds",
  anchor_alignment: "center",
})

/**
 * A two-pad chip resistor, e.g. `resistor("R1", { footprint: "res0402" })`.
 * `footprint: null` leaves out the CAD component that names the footprint.
 */
export const resistor = (
  name: string,
  {
    resistance = 10_000,
    side,
    footprint = "res0402",
    size,
    manufacturerPartNumber,
  }: {
    resistance?: number
    side?: Side
    footprint?: string | null
    size?: { width: number; height: number }
    manufacturerPartNumber?: string
  } = {},
): AnyCircuitElement[] => {
  const source: SourceSimpleResistor = {
    type: "source_component",
    ftype: "simple_resistor",
    source_component_id: `source_${name}`,
    name,
    resistance,
    ...(manufacturerPartNumber
      ? { manufacturer_part_number: manufacturerPartNumber }
      : {}),
  }
  return twoPadChip(source, { side, footprint, size })
}

export const twoPadChip = (
  source: SourceSimpleCapacitor | SourceSimpleInductor | SourceSimpleResistor,
  {
    footprint,
    side = "top",
    size = { width: 1.56, height: 0.64 },
  }: {
    footprint: string | null
    side?: Side
    size?: { width: number; height: number }
  },
): AnyCircuitElement[] => {
  const { name } = source
  return [
    source,
    pcbComponent(name, { side, ...size }),
    smtPad(name, 0, side),
    smtPad(name, 1, side),
    ...(footprint === null ? [] : [cadComponent(name, footprint)]),
  ]
}

/** A through-hole pin header with no part number and no surface-mount pads. */
export const pinHeader = (name: string, pinCount = 4): AnyCircuitElement[] => {
  const source: SourceSimplePinHeader = {
    type: "source_component",
    ftype: "simple_pin_header",
    source_component_id: `source_${name}`,
    name,
    pin_count: pinCount,
    gender: "male",
  }
  const holes = Array.from(
    { length: pinCount },
    (_, index): PcbPlatedHole => ({
      type: "pcb_plated_hole",
      pcb_plated_hole_id: `pcb_plated_hole_${name}_${index}`,
      pcb_component_id: `pcb_${name}`,
      shape: "circle",
      x: index * 2.54,
      y: 0,
      hole_diameter: 1,
      outer_diameter: 1.5,
      layers: ["top", "bottom"],
      port_hints: [String(index + 1)],
    }),
  )
  return [
    source,
    pcbComponent(name, { side: "top", width: pinCount * 2.54, height: 2.5 }),
    ...holes,
  ]
}

/** A mounting hole: a component whose footprint is only an unplated hole. */
export const mountingHole = (name: string): AnyCircuitElement[] => {
  const source: SourceSimplePinHeader = {
    type: "source_component",
    ftype: "simple_pin_header",
    source_component_id: `source_${name}`,
    name,
    pin_count: 0,
    gender: "male",
  }
  const hole: PcbHole = {
    type: "pcb_hole",
    pcb_hole_id: `pcb_hole_${name}`,
    pcb_component_id: `pcb_${name}`,
    hole_shape: "circle",
    hole_diameter: 3.2,
    x: 10,
    y: 5,
  }
  return [
    source,
    pcbComponent(name, { side: "top", width: 3.2, height: 3.2 }),
    hole,
  ]
}
