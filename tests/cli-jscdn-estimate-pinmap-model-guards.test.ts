import { describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { AnyCircuitElement } from "circuit-json"
import { getCircuithubEstimateInput } from "lib/circuithub/estimate/circuithub-estimate-input"
import { getFootprinterToTargetPinMap } from "lib/import/footprinter/get-footprinter-to-target-pin-map"
import { getImported3dModelInfo } from "lib/import/get-imported-3d-model-info"
import { getJscdnDir } from "lib/shared/jscdn-directory"

describe("getJscdnDir", () => {
  test("trims padded directory paths and rejects whitespace-only values", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "jscdn-guard-"))
    try {
      expect(getJscdnDir(`  ${tmpDir}  `)).toBe(path.resolve(tmpDir))
      expect(() => getJscdnDir("   ")).toThrow(
        "TSCIRCUIT_JSCDN_DIR must be a directory path",
      )
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})

describe("getCircuithubEstimateInput", () => {
  test("falls back to finite outline bounds when width/height are invalid and defaults invalid num_layers", () => {
    const input = getCircuithubEstimateInput([
      {
        type: "pcb_board",
        pcb_board_id: "b1",
        center: { x: 0, y: 0 },
        width: Number.NaN,
        height: 0,
        num_layers: 0,
        thickness: 1.6,
        material: "fr4",
        outline: [
          { x: Number.NaN, y: 10 },
          { x: 0, y: 0 },
          { x: 40, y: 0 },
          { x: 40, y: 25 },
          { x: 0, y: 25 },
        ],
      } as unknown as AnyCircuitElement,
    ])
    expect(input.board).toEqual({
      widthMm: 40,
      heightMm: 25,
      layers: 2,
    })
  })
})

describe("getFootprinterToTargetPinMap", () => {
  test("uses polygon pad bounding-box centers, skips blank port hints, and returns null when empty", () => {
    expect(getFootprinterToTargetPinMap([], [])).toBeNull()

    const target = [
      {
        type: "pcb_smtpad",
        pcb_smtpad_id: "p1",
        shape: "polygon",
        layer: "top",
        points: [
          { x: -12, y: -1 },
          { x: -8, y: -1 },
          { x: -8, y: 1 },
          { x: -12, y: 1 },
        ],
        port_hints: ["   ", "A"],
      },
      {
        type: "pcb_smtpad",
        pcb_smtpad_id: "p2",
        shape: "polygon",
        layer: "top",
        points: [
          { x: 8, y: -1 },
          { x: 12, y: -1 },
          { x: 12, y: 1 },
          { x: 8, y: 1 },
        ],
        port_hints: ["K"],
      },
    ] as unknown as AnyCircuitElement[]

    const footprinter = [
      {
        type: "pcb_smtpad",
        pcb_smtpad_id: "f1",
        shape: "rect",
        layer: "top",
        x: 10,
        y: 0,
        width: 2,
        height: 2,
        port_hints: ["1"],
      },
      {
        type: "pcb_smtpad",
        pcb_smtpad_id: "f2",
        shape: "rect",
        layer: "top",
        x: -10,
        y: 0,
        width: 2,
        height: 2,
        port_hints: ["2"],
      },
    ] as unknown as AnyCircuitElement[]

    const pinMap = getFootprinterToTargetPinMap(target, footprinter)
    expect(pinMap).not.toBeNull()
    expect(pinMap?.get("pin1")).toBe("K")
    expect(pinMap?.get("pin2")).toBe("A")
  })
})

describe("getImported3dModelInfo", () => {
  test("ignores whitespace-only CAD URLs and blank footprinter strings", () => {
    expect(
      getImported3dModelInfo({
        cadComponent: {
          model_obj_url: "   ",
          model_step_url: "\t",
        },
        footprintConversion: {
          mode: "footprinter",
          candidate: {
            footprinterString: "   ",
          } as any,
        },
      }),
    ).toEqual({
      isAvailable: false,
      closestFootprinter: {
        footprinterString: "   ",
      } as any,
    })
  })
})
