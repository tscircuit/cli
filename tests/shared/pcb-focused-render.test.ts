import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { convertSvgToPngBuffer } from "lib/shared/convert-svg-to-png"
import { parsePcbViewport } from "lib/shared/pcb-render-options"
import {
  convertCircuitJsonToPcbSvg,
  getPcbComponentViewport,
} from "lib/shared/render-pcb-svg"

const readPngDimensions = (pngBytes: Uint8Array) => {
  const buf = Buffer.from(pngBytes)
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a")
  expect(buf.subarray(12, 16).toString("ascii")).toBe("IHDR")
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  }
}

export const largeBoardFixture = [
  {
    type: "pcb_board",
    pcb_board_id: "board_0",
    center: { x: 0, y: 0 },
    width: 216,
    height: 84,
    num_layers: 2,
    thickness: 1.6,
  },
  {
    type: "source_component",
    source_component_id: "sc_j1",
    name: "J1",
    ftype: "simple_chip",
  },
  {
    type: "source_component",
    source_component_id: "sc_u1",
    name: "U1",
    ftype: "simple_chip",
  },
  {
    type: "source_port",
    source_port_id: "sp_j1_1",
    source_component_id: "sc_j1",
    name: "VBUS",
    pin_number: 1,
    port_hints: ["1", "pin1", "VBUS"],
  },
  {
    type: "source_port",
    source_port_id: "sp_u1_1",
    source_component_id: "sc_u1",
    name: "VIN",
    pin_number: 1,
    port_hints: ["1", "pin1", "VIN"],
  },
  {
    type: "source_net",
    source_net_id: "net_vbus",
    name: "VBUS",
    member_source_group_ids: [],
  },
  {
    type: "source_trace",
    source_trace_id: "st_vbus",
    connected_source_port_ids: ["sp_j1_1", "sp_u1_1"],
    connected_source_net_ids: ["net_vbus"],
  },
  {
    type: "pcb_component",
    pcb_component_id: "pc_j1",
    source_component_id: "sc_j1",
    center: { x: -95, y: 30 },
    width: 7,
    height: 9,
    layer: "top",
    rotation: 90,
    obstructs_within_bounds: true,
  },
  {
    type: "pcb_component",
    pcb_component_id: "pc_u1",
    source_component_id: "sc_u1",
    center: { x: 20, y: -10 },
    width: 6,
    height: 6,
    layer: "top",
    rotation: 0,
    obstructs_within_bounds: true,
  },
  {
    type: "pcb_port",
    pcb_port_id: "pp_j1_1",
    pcb_component_id: "pc_j1",
    source_port_id: "sp_j1_1",
    x: -95,
    y: 30,
    layers: ["top"],
  },
  {
    type: "pcb_port",
    pcb_port_id: "pp_u1_1",
    pcb_component_id: "pc_u1",
    source_port_id: "sp_u1_1",
    x: 20,
    y: -10,
    layers: ["top"],
  },
  {
    type: "pcb_smtpad",
    pcb_smtpad_id: "pad_j1_1",
    pcb_component_id: "pc_j1",
    pcb_port_id: "pp_j1_1",
    port_hints: ["1", "pin1"],
    shape: "rect",
    layer: "top",
    x: -95,
    y: 30,
    width: 1.4,
    height: 0.8,
  },
  {
    type: "pcb_smtpad",
    pcb_smtpad_id: "pad_u1_1",
    pcb_component_id: "pc_u1",
    pcb_port_id: "pp_u1_1",
    port_hints: ["1", "pin1"],
    shape: "rect",
    layer: "top",
    x: 20,
    y: -10,
    width: 1.2,
    height: 0.8,
  },
  {
    type: "pcb_trace",
    pcb_trace_id: "pt_vbus",
    source_trace_id: "st_vbus",
    route: [
      { route_type: "wire", x: -95, y: 30, width: 0.5, layer: "top" },
      { route_type: "wire", x: 20, y: 30, width: 0.5, layer: "top" },
      { route_type: "wire", x: 20, y: -10, width: 0.5, layer: "top" },
    ],
  },
] as unknown as AnyCircuitElement[]

test("parsePcbViewport parses positive and negative viewports and rejects invalid boxes", () => {
  expect(parsePcbViewport("0,0,40,30")).toEqual({
    minX: 0,
    minY: 0,
    maxX: 40,
    maxY: 30,
  })
  expect(parsePcbViewport(" -12.5 , -5 , 7.5 , 15 ")).toEqual({
    minX: -12.5,
    minY: -5,
    maxX: 7.5,
    maxY: 15,
  })
  expect(() => parsePcbViewport("0,0,40")).toThrow("minX,minY,maxX,maxY")
  expect(() => parsePcbViewport("10,0,10,20")).toThrow("maxX > minX")
  expect(() => parsePcbViewport("0,10,20,5")).toThrow("maxY > minY")
  expect(() => parsePcbViewport("0,0,NaN,20")).toThrow("finite")
})

test("getPcbComponentViewport handles rotation, padding, leading dot, and unknown components", () => {
  // J1 is 7x9 rotated 90 deg -> 9mm wide x 7mm tall around (-95, 30)
  expect(getPcbComponentViewport(largeBoardFixture, "J1", 10)).toEqual({
    minX: -109.5,
    minY: 16.5,
    maxX: -80.5,
    maxY: 43.5,
  })
  expect(getPcbComponentViewport(largeBoardFixture, ".J1")).toEqual({
    minX: -101.5,
    minY: 24.5,
    maxX: -88.5,
    maxY: 35.5,
  })
  expect(() => getPcbComponentViewport(largeBoardFixture, "U99")).toThrow(
    'PCB component "U99" was not found. Available PCB components: J1, U1.',
  )
})

test("convertCircuitJsonToPcbSvg and PNG rasterization honor focus, viewport, pxPerMm, width/height, pin numbers, highlights, and xRayNets", () => {
  const defaultPng = convertSvgToPngBuffer(
    convertCircuitJsonToPcbSvg(largeBoardFixture),
  )
  expect(readPngDimensions(defaultPng)).toEqual({ width: 800, height: 600 })

  // J1 rotated 90 deg (9x7 mm) + 10 mm padding on each side = 29 x 27 mm; at 40 px/mm = 1160 x 1080 px
  const focusedSvg = convertCircuitJsonToPcbSvg(largeBoardFixture, {
    focus: "J1",
    padding: 10,
    pxPerMm: 40,
    showPinNumbers: true,
    highlightComponents: ["J1"],
  })
  expect(focusedSvg).toContain('width="1160"')
  expect(focusedSvg).toContain('height="1080"')
  expect(focusedSvg).toContain('data-type="pcb_pad_pin_number"')
  expect(focusedSvg).toContain('data-highlight-component="J1"')
  expect(readPngDimensions(convertSvgToPngBuffer(focusedSvg))).toEqual({
    width: 1160,
    height: 1080,
  })

  // Arbitrary 40x30 mm viewport combined with X-Ray net and single --width derives exact 4:3 height
  const viewportXRaySvg = convertCircuitJsonToPcbSvg(largeBoardFixture, {
    viewport: { minX: -100, minY: 10, maxX: -60, maxY: 40 },
    width: 1200,
    xRayNets: ["VBUS"],
    layer: "top",
    highlightComponents: ["J1"],
  })
  expect(viewportXRaySvg).toContain('data-x-ray="selected"')
  expect(viewportXRaySvg).toContain('data-highlight-component="J1"')
  expect(readPngDimensions(convertSvgToPngBuffer(viewportXRaySvg))).toEqual({
    width: 1200,
    height: 900,
  })

  // Single --height derives aspect-matched width
  const heightOnlyPng = convertSvgToPngBuffer(
    convertCircuitJsonToPcbSvg(largeBoardFixture, {
      viewport: { minX: 0, minY: 0, maxX: 40, maxY: 20 },
      height: 500,
    }),
  )
  expect(readPngDimensions(heightOnlyPng)).toEqual({
    width: 1000,
    height: 500,
  })

  expect(() =>
    convertCircuitJsonToPcbSvg(largeBoardFixture, {
      focus: "J1",
      viewport: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
    }),
  ).toThrow("--focus and --viewport cannot be used together")
  expect(() =>
    convertCircuitJsonToPcbSvg(largeBoardFixture, {
      padding: 5,
    }),
  ).toThrow("--padding requires --focus")
  expect(() =>
    convertCircuitJsonToPcbSvg(largeBoardFixture, {
      pxPerMm: 20,
      width: 1000,
    }),
  ).toThrow("--px-per-mm cannot be combined with --width or --height")
})
