import "bun-match-svg"
import { expect, test } from "bun:test"
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { convertKicadFootprintToTsx } from "cli/convert/convert-kicad-footprint-to-tsx"
import { convertCircuitJsonToPcbSvg } from "lib/shared/render-pcb-svg"
import { RootCircuit } from "tscircuit"

const footprint = await readFile(
  path.join(
    import.meta.dir,
    "../../fixtures/assets/reference-fields.kicad_mod",
  ),
  "utf8",
)

async function renderInstances(modContent = footprint) {
  const directory = await mkdtemp(path.join(tmpdir(), "tsci-reference-"))
  try {
    await symlink(
      path.join(process.cwd(), "node_modules"),
      path.join(directory, "node_modules"),
      process.platform === "win32" ? "junction" : "dir",
    )
    const inputPath = path.join(directory, "ReferenceFields.kicad_mod")
    const output = path.join(directory, "ReferenceFields.tsx")
    await writeFile(inputPath, modContent)
    await convertKicadFootprintToTsx({
      inputPath,
      output,
      name: "ReferenceFields",
    })
    const { ReferenceFields } = await import(pathToFileURL(output).href)
    const circuit = new RootCircuit()
    circuit.add(
      <board width={18} height={10} routingDisabled>
        <ReferenceFields name="U1" pcbX={-4} schX={-2} />
        <ReferenceFields name="U2" pcbX={4} schX={2} />
      </board>,
    )
    await circuit.renderUntilSettled()
    return {
      circuitJson: circuit.getCircuitJson(),
      silkscreen: circuit.db.pcb_silkscreen_text.list(),
      fabrication: circuit.db.pcb_fabrication_note_text.list(),
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

// Keep the snapshot outside test.failing: a snapshot mismatch must fail CI.
test("converted reference labels on two footprint instances", async () => {
  const { circuitJson } = await renderInstances()
  await expect(
    convertCircuitJsonToPcbSvg(circuitJson, {
      width: 900,
      height: 550,
      layer: "top",
      showFabricationNotes: true,
      shouldDrawRatsNest: false,
    }),
  ).toMatchSvgSnapshot(import.meta.path, "two-instances")
})

test.failing("KiCad reference fields use each instance name", async () => {
  const { silkscreen } = await renderInstances()
  expect(silkscreen.map((text) => text.text).sort()).toEqual([
    "KEEP_LITERAL",
    "KEEP_LITERAL",
    "U1",
    "U2",
  ])
})

test.failing(
  "fabrication reference variables use each instance name",
  async () => {
    const { fabrication } = await renderInstances()
    expect(fabrication.map((text) => text.text).sort()).toEqual([
      "Ref: U1 / U1",
      "Ref: U2 / U2",
      "U1",
      "U1",
      "U2",
      "U2",
    ])
  },
)

test.failing(
  "KiCad 8 Reference properties retain their role independently of their value",
  async () => {
    const modernFootprint = footprint
      .replace('fp_text reference "REF**"', 'property "Reference" "IC99"')
      .replace('fp_text user "KEEP_LITERAL"', 'fp_text user "REF**"')
    const { silkscreen } = await renderInstances(modernFootprint)
    expect(silkscreen.map((text) => text.text).sort()).toEqual([
      "REF**",
      "REF**",
      "U1",
      "U2",
    ])
  },
)

test("reference fields keep their placement, size, font and layer", async () => {
  const { silkscreen, fabrication } = await renderInstances()
  const referenceLabels = silkscreen.filter(
    (text) => text.anchor_position.y === 2,
  )
  expect(referenceLabels).toHaveLength(2)
  expect(referenceLabels.map((text) => text.anchor_position.x).sort()).toEqual([
    -4, 4,
  ])
  for (const text of referenceLabels) {
    expect(text).toMatchObject({
      layer: "top",
      font: "tscircuit2024",
      font_size: 1,
      anchor_alignment: "center",
    })
  }
  expect(fabrication).toHaveLength(6)
  for (const text of fabrication) {
    expect(text.layer).toBe("top")
    expect(text.font_size).toBe(0.5)
  }
})
