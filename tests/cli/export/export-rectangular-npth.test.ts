import { beforeAll, expect, test } from "bun:test"
import path from "node:path"
import type { PcbHole } from "circuit-json"
import JSZip from "jszip"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import "bun-match-svg"

const centers = [-4, -2, 0, 2]
const holes = [
  ...centers.map((x, i) => ({
    type: "pcb_hole",
    pcb_hole_id: `rect_${i}`,
    x,
    y: 0,
    hole_shape: "rect",
    hole_width: 1,
    hole_height: 0.5,
    ...[
      { soldermask_margin: 0.15, is_covered_with_solder_mask: false },
      { soldermask_margin: 0.15, is_covered_with_solder_mask: true },
      { soldermask_margin: 0 },
      {},
    ][i],
  })),
  {
    type: "pcb_hole",
    pcb_hole_id: "round",
    x: 4,
    y: 0,
    hole_shape: "circle",
    hole_diameter: 0.6,
  },
]

// Read the metric 4.6 flashes used by this fixture, resolving each selected
// aperture so an unused definition cannot satisfy a mask assertion.
function readMask(layer: string) {
  const apertures = new Map<string, number[]>()
  const flashes: number[][] = []
  let selected = ""
  for (const line of layer.split("\n")) {
    const def = line.match(/^%ADD(\d+)[RC],([\d.X]+)\*/)
    if (def) apertures.set(def[1], def[2].split("X").map(Number))
    const tool = line.match(/^D(\d+)\*/)
    if (tool) selected = tool[1]
    const flash = line.match(/^X(-?\d+)Y(-?\d+)D03\*/)
    if (flash)
      flashes.push([
        Number(flash[1]) / 1e6,
        Number(flash[2]) / 1e6,
        ...apertures.get(selected)!,
      ])
  }
  return flashes.sort(([a], [b]) => a - b)
}

async function readZip(file: string) {
  const zip = await JSZip.loadAsync(await Bun.file(file).arrayBuffer())
  const read = (name: string) => zip.file(name)!.async("string")
  const edge = await read("Edge_Cuts.gbr")
  const paths: number[][][] = []
  for (const [, x, y, op] of edge.matchAll(/^X(-?\d+)Y(-?\d+)D0([12])\*/gm)) {
    if (op === "2") paths.push([])
    paths.at(-1)!.push([Number(x) / 1e6, Number(y) / 1e6])
  }
  const drill = await read("drill_npth.drl")
  // G85 can follow its start point on the same line or the next.
  const tools = new Map(
    Array.from(
      drill.matchAll(/^(T\d+)C([\d.]+)/gm),
      (m) => [m[1], Number(m[2])] as const,
    ),
  )
  const hits: number[][] = []
  let diameter = 0
  for (const line of drill.replaceAll("\nG85", "G85").split("\n")) {
    if (tools.has(line)) diameter = tools.get(line)!
    if (line.startsWith("X"))
      hits.push([
        diameter,
        ...Array.from(line.matchAll(/[XY](-?[\d.]+)/g), (m) => Number(m[1])),
      ])
  }
  return {
    top: readMask(await read("F_Mask.gbr")),
    bottom: readMask(await read("B_Mask.gbr")),
    paths,
    hits,
    drills: Object.keys(zip.files).filter((name) => name.endsWith(".drl")),
  }
}

type Output = Awaited<ReturnType<typeof readZip>>
let built: PcbHole[]
let imported: Output
let raw: Output

beforeAll(async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const file = (name: string) => path.join(tmpDir, name)
  await Bun.write(file("holes.json"), JSON.stringify(holes))
  await Bun.write(
    file("imported.tsx"),
    `
    import holes from "./holes.json"
    export default () => <board width={14} height={6} routingDisabled>
      <chip name="U1" footprint={holes} />
    </board>
  `,
  )
  await Bun.write(
    file("raw.circuit.json"),
    JSON.stringify([
      {
        type: "pcb_board",
        pcb_board_id: "b",
        center: { x: 0, y: 0 },
        width: 14,
        height: 6,
        num_layers: 2,
        thickness: 1.6,
      },
      ...holes,
    ]),
  )
  const run = async (command: string) => {
    const { exitCode, stderr } = await runCommand(command)
    expect(exitCode, stderr).toBe(0)
  }
  await run("tsci build imported.tsx --disable-parts-engine")
  const circuit = await Bun.file(file("dist/imported/circuit.json")).json()
  built = circuit.filter((e: { type: string }) => e.type === "pcb_hole")
  built.sort((a, b) => a.x - b.x)
  await run("tsci export imported.tsx -f gerbers -o imported.zip")
  await run("tsci export raw.circuit.json -f gerbers -o raw.zip")
  imported = await readZip(file("imported.zip"))
  raw = await readZip(file("raw.zip"))
}, 60000)

test("imported footprint retains hole geometry and the round NPTH drill", () => {
  expect(built).toMatchObject([
    ...centers.map((x) => ({
      x,
      y: 0,
      hole_shape: "rect",
      hole_width: 1,
      hole_height: 0.5,
    })),
    { x: 4, y: 0, hole_shape: "circle", hole_diameter: 0.6 },
  ])
  for (const output of [raw, imported]) {
    expect(output.drills).toEqual(["drill_npth.drl"])
    expect(output.hits.filter((hit) => hit.length === 3)).toEqual([[0.6, 4, 0]])
  }
})

test.failing(
  "build preserves mask coverage and distinguishes zero from omitted margin",
  () => {
    expect(
      built.map((h) => [h.is_covered_with_solder_mask, h.soldermask_margin]),
    ).toEqual([
      [false, 0.15],
      [true, 0.15],
      [false, 0],
      [false, undefined],
      [false, undefined],
    ])
  },
)

for (const source of ["raw", "imported"] as const) {
  test.failing(
    `${source} Gerber ZIP opens both masks except at the covered rectangle`,
    () => {
      const { top, bottom } = source === "raw" ? raw : imported
      const expected = [
        [-4, 0, 1.3, 0.8],
        [0, 0, 1, 0.5],
        [2, 0, 1, 0.5],
        [4, 0, 0.6],
      ]
      expect({ top, bottom }).toEqual({ top: expected, bottom: expected })
    },
  )
}

test.failing("rectangles are closed Edge.Cuts contours", () => {
  for (const output of [raw, imported]) {
    expect(output.paths).toHaveLength(5) // board perimeter plus four holes
    for (const x of centers) {
      const corners = [
        [x - 0.5, 0.25],
        [x + 0.5, 0.25],
        [x + 0.5, -0.25],
        [x - 0.5, -0.25],
      ]
      const loop = output.paths.find(
        ([first]) => first[0] === x - 0.5 || first[0] === x + 0.5,
      )
      expect(loop).toBeDefined()
      expect(loop).toHaveLength(5)
      expect(loop![4]).toEqual(loop![0])
      expect(loop!.slice(0, 4)).toEqual(expect.arrayContaining(corners))
      for (const [i, [a, b]] of loop!.slice(1).entries()) {
        expect(a === loop![i][0] || b === loop![i][1]).toBe(true)
      }
    }
  }
})

test.failing("only the round control appears in the NPTH file", () => {
  expect(raw.hits).toEqual([[0.6, 4, 0]])
  expect(imported.hits).toEqual([[0.6, 4, 0]])
})

// Dashed guides show nominal rectangle locations, including the covered hole.
// Only solid shapes come from the manufacturing files.
const guides = centers
  .map(
    (x) =>
      `<rect x="${x - 0.5}" y="-0.25" width="1" height="0.5" fill="none" stroke="#8494a3" stroke-width="0.025" stroke-dasharray="0.06 0.05"/>`,
  )
  .join("\n")

// Crop to the hole row. Render the actual ZIP, including incorrect G85 slots.
test("imported NPTH profile and drill tool paths", async () => {
  const cuts = imported.paths.map(
    (points) =>
      `<polyline points="${points.join(" ")}" fill="none" stroke="#155488" stroke-width="0.05"/>`,
  )
  const drills = imported.hits.map(
    ([d, x, y, x2 = x, y2 = y]) =>
      `<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="#e87636" stroke-width="${d}" stroke-linecap="round"/>`,
  )
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="120" viewBox="-5 -0.75 10 1.5">
    ${guides}
    ${cuts.join("\n")}
    ${drills.join("\n")}
  </svg>`
  await expect(svg).toMatchSvgSnapshot(
    import.meta.path,
    "rectangular-npth-profile",
  )
})

test("imported NPTH top and bottom mask openings", async () => {
  const rows = [imported.top, imported.bottom].map((flashes, i) => {
    const shapes = flashes.map(([x, y, w, h]) =>
      h
        ? `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}"/>`
        : `<circle cx="${x}" cy="${y}" r="${w / 2}"/>`,
    )
    return `<g transform="translate(0 ${i * 1.5})" fill="#16877a">${guides}${shapes.join("\n")}</g>`
  })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="240" viewBox="-5 -0.75 10 3">
    ${rows.join("\n")}
  </svg>`
  await expect(svg).toMatchSvgSnapshot(
    import.meta.path,
    "rectangular-npth-masks",
  )
})
