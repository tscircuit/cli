import { expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import type { PlatformConfig } from "@tscircuit/props"
import type { AnyCircuitElement } from "circuit-json"
import JSZip from "jszip"
import { exportSnippet } from "lib/shared/export-snippet"

function pads(id: string, centers: number[][]): AnyCircuitElement[] {
  return centers.map(([x, y], index) => ({
    type: "pcb_smtpad",
    pcb_smtpad_id: `${id}_pad_${index}`,
    pcb_component_id: id,
    layer: "top",
    shape: "rect",
    width: 0.5,
    height: 0.5,
    x,
    y,
    port_hints: [`pin${index + 1}`],
  }))
}

const resetter = [
  {
    type: "source_component",
    source_component_id: "source_u6",
    ftype: "simple_chip",
    name: "U6",
    supplier_part_numbers: { jlcpcb: ["C19170931"], pcbway: ["other"] },
  },
  {
    type: "pcb_component",
    pcb_component_id: "u6",
    source_component_id: "source_u6",
    center: { x: 0, y: 3.82 },
    width: 3,
    height: 3,
    layer: "top",
    rotation: 90,
    obstructs_within_bounds: true,
  },
  // U6 has already been rotated 90 degrees on the board.
  ...pads("u6", [
    [-0.95, 2.67],
    [0, 2.67],
    [0.95, 2.67],
    [0.95, 4.97],
    [0, 4.97],
    [-0.95, 4.97],
  ]),
  {
    type: "source_component",
    source_component_id: "source_q2",
    ftype: "simple_chip",
    name: "Q2",
    supplier_part_numbers: { jlcpcb: ["C20634976"] },
  },
  {
    type: "pcb_component",
    pcb_component_id: "q2",
    source_component_id: "source_q2",
    center: { x: -10.1, y: -9.1 },
    width: 3,
    height: 3,
    layer: "top",
    rotation: 0,
    pin1_location: "leftside_top",
    obstructs_within_bounds: true,
  },
] satisfies AnyCircuitElement[]

async function exportGerbers(
  circuitJson: AnyCircuitElement[],
  platformConfig: PlatformConfig,
) {
  const directory = await mkdtemp(path.join(tmpdir(), "tsci-part-orientation-"))
  const filePath = path.join(directory, "orientation.circuit.json")
  const outputPath = path.join(directory, "gerbers.zip")
  try {
    await writeFile(filePath, JSON.stringify(circuitJson))
    let exitCode: number | undefined
    let error: string | undefined
    let success = false
    await exportSnippet({
      filePath,
      outputPath,
      platformConfig,
      format: "gerbers",
      onExit: (code) => {
        exitCode = code
      },
      onError: (message) => {
        error = message
      },
      onSuccess: () => {
        success = true
      },
    })
    expect(await Bun.file(filePath).json()).toEqual(circuitJson)
    const file = Bun.file(outputPath)
    const csv = (await file.exists())
      ? await (await JSZip.loadAsync(await file.arrayBuffer()))
          .file("pick_and_place.csv")!
          .async("string")
      : undefined
    return { exitCode, error, success, csv }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

test("gerber export resolves missing JLCPCB pin-1 locations in saved Circuit JSON", async () => {
  const lookups: string[] = []
  const result = await exportGerbers(resetter, {
    partsEngine: {
      findPart: async () => ({}),
      fetchPartCircuitJson: ({ supplierPartNumber }) => {
        lookups.push(supplierPartNumber!)
        if (supplierPartNumber === "C19170931") {
          return pads("esd", [
            [1.2, -0.95],
            [1.2, 0],
            [1.2, 0.95],
            [-1.2, 0.95],
            [-1.2, 0],
            [-1.2, -0.95],
          ])
        }
        return pads("fet", [
          [1.235, -0.95],
          [1.235, 0.95],
          [-1.235, 0],
        ])
      },
    },
  })
  expect(result.error).toBeUndefined()
  expect(result.exitCode).toBe(0)
  expect(lookups).toEqual(["C19170931", "C20634976"])
  expect(result.csv).toContain("U6,0.000,3.820,top,270")
  expect(result.csv).toContain("Q2,-10.100,-9.100,top,180")
})

test("gerber export uses existing JLCPCB pin-1 metadata offline", async () => {
  const verified = resetter.map((e) =>
    e.type === "pcb_component"
      ? {
          ...e,
          supplier_pin1_location_map: { jlcpcb: "rightside_bottom" as const },
        }
      : e,
  )
  const result = await exportGerbers(verified, { partsEngineDisabled: true })
  expect(result.exitCode).toBe(0)
  expect(result.csv).toContain("U6,0.000,3.820,top,270")
  expect(result.csv).toContain("Q2,-10.100,-9.100,top,180")
})

test("gerber export stops before writing a ZIP with unverified JLCPCB rotations", async () => {
  const result = await exportGerbers(resetter, { partsEngineDisabled: true })
  expect(result.exitCode).toBe(1)
  expect(result.success).toBe(false)
  expect(result.csv).toBeUndefined()
  expect(result.error).toContain("U6 (jlcpcb:C19170931)")
  expect(result.error).toContain("Q2 (jlcpcb:C20634976)")
  expect(result.error).toContain("supplier_pin1_location_map")
})

const diode: AnyCircuitElement[] = [
  {
    type: "source_component",
    source_component_id: "d3",
    name: "D3",
    ftype: "simple_diode",
    supplier_part_numbers: { jlcpcb: ["C22452"] },
  },
  {
    type: "source_port",
    source_component_id: "d3",
    source_port_id: "cathode",
    pin_number: 1,
    name: "cathode",
  },
  {
    type: "pcb_component",
    pcb_component_id: "pcb_d3",
    source_component_id: "d3",
    center: { x: 0, y: 0 },
    layer: "top",
    rotation: 0,
    width: 5,
    height: 3,
    pin1_location: "topside_left",
    obstructs_within_bounds: true,
  },
]

test("gerber export rejects a supplier diode with opposite pin-1 polarity", async () => {
  const result = await exportGerbers(diode, {
    partsEngine: {
      findPart: async () => ({}),
      fetchPartCircuitJson: () => [
        {
          type: "source_port",
          source_component_id: "supplier",
          source_port_id: "a",
          pin_number: 1,
          name: "pin1",
          port_hints: ["A"],
        },
        ...pads("supplier", [
          [2.5, 0],
          [-2.5, 0],
        ]),
      ],
    },
  })
  expect(result.exitCode).toBe(1)
  expect(result.csv).toBeUndefined()
  expect(result.error).toContain("D3 (jlcpcb:C22452)")
  expect(result.error).toContain("cathode")
  expect(result.error).toContain("anode")
})

test("existing placement metadata cannot override a pin-1 error reported by core", async () => {
  const message = "D3 and jlcpcb:C22452 disagree on pin 1 polarity"
  const result = await exportGerbers(
    [
      ...diode.map((e) =>
        e.type === "pcb_component"
          ? {
              ...e,
              supplier_pin1_location_map: {
                jlcpcb: "bottomside_right" as const,
              },
            }
          : e,
      ),
      {
        type: "source_component_misconfigured_error",
        error_type: "source_component_misconfigured_error",
        source_component_misconfigured_error_id: "error",
        source_component_ids: ["d3"],
        source_port_ids: ["cathode"],
        message,
      },
    ],
    { partsEngineDisabled: true },
  )
  expect(result.exitCode).toBe(1)
  expect(result.csv).toBeUndefined()
  expect(result.error).toContain(message)
})

test("gerber export still supports parts without a JLCPCB number", async () => {
  const unassigned = resetter.map((e) =>
    e.type === "source_component" ? { ...e, supplier_part_numbers: {} } : e,
  )
  const result = await exportGerbers(unassigned, { partsEngineDisabled: true })
  expect(result.exitCode).toBe(0)
  expect(result.csv).toContain("U6,0.000,3.820,top,90")
})
