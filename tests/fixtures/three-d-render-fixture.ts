import type { AnyCircuitElement } from "circuit-json"
import { decodeImageFromBuffer } from "poppygl"

export const wideBoard216x84CircuitJson = [
  {
    type: "pcb_board",
    pcb_board_id: "pcb_board_wide",
    center: { x: 0, y: 0 },
    width: 216,
    height: 84,
    thickness: 1.6,
    num_layers: 2,
    material: "fr4",
  },
  {
    type: "source_component",
    source_component_id: "sc_j1",
    name: "J1",
    ftype: "simple_chip",
  },
  {
    type: "pcb_component",
    pcb_component_id: "pc_j1",
    source_component_id: "sc_j1",
    center: { x: -96, y: 30 },
    width: 9,
    height: 7,
    layer: "top",
    rotation: 0,
    obstructs_within_bounds: true,
  },
  {
    type: "pcb_smtpad",
    pcb_smtpad_id: "pad_j1_1",
    pcb_component_id: "pc_j1",
    shape: "rect",
    layer: "top",
    x: -96,
    y: 30,
    width: 2,
    height: 1,
  },
] as unknown as AnyCircuitElement[]

export const measureOpaqueBounds = async (pngBytes: Uint8Array) => {
  const buf = Buffer.from(pngBytes)
  if (buf.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
    throw new Error("Expected valid PNG signature")
  }
  const ihdrWidth = buf.readUInt32BE(16)
  const ihdrHeight = buf.readUInt32BE(20)

  const decoded = await decodeImageFromBuffer(pngBytes, "image/png")

  let minX = decoded.width
  let minY = decoded.height
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < decoded.height; y++) {
    for (let x = 0; x < decoded.width; x++) {
      const alpha = decoded.data[(y * decoded.width + x) * 4 + 3]!
      if (alpha > 0) {
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }

  return {
    imageWidth: ihdrWidth,
    imageHeight: ihdrHeight,
    minX,
    minY,
    maxX,
    maxY,
    occupiedWidth: maxX >= minX ? maxX - minX + 1 : 0,
    occupiedHeight: maxY >= minY ? maxY - minY + 1 : 0,
  }
}
