import { expect, test } from "bun:test"
import fs from "node:fs"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { largeBoardFixture } from "../../shared/pcb-focused-render.test"

const readPngDimensions = async (filePath: string) => {
  const buf = Buffer.from(await Bun.file(filePath).arrayBuffer())
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a")
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  }
}

test("tsci export -f pcb-png supports --focus, --padding, --px-per-mm, --show-pin-numbers, and --highlight-component", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(
    join(tmpDir, "board.circuit.json"),
    JSON.stringify(largeBoardFixture),
  )

  const outPng = join(tmpDir, "j1.png")
  const result = await runCommand(
    `tsci export board.circuit.json -f pcb-png --focus J1 --padding 10 --px-per-mm 40 --show-pin-numbers --highlight-component J1 -o ${outPng}`,
  )

  expect(result.exitCode).toBe(0)
  expect(result.stderr).toBe("")
  expect(await readPngDimensions(outPng)).toEqual({
    width: 1160,
    height: 1080,
  })
}, 120_000)

test("tsci export -f pcb-png composes --viewport with --x-ray-net, --layer, and --width", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(
    join(tmpDir, "board.circuit.json"),
    JSON.stringify(largeBoardFixture),
  )

  const outPng = join(tmpDir, "usb-region.png")
  const result = await runCommand(
    `tsci export board.circuit.json -f pcb-png --viewport -100,10,-60,40 --x-ray-net VBUS --layer top --width 1200 -o ${outPng}`,
  )

  expect(result.exitCode).toBe(0)
  expect(result.stderr).toBe("")
  expect(await readPngDimensions(outPng)).toEqual({
    width: 1200,
    height: 900,
  })
}, 120_000)

test("tsci build --pcb-png --pcb-svgs honors --focus, --padding, --px-per-mm, and --show-pin-numbers", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(
    join(tmpDir, "board.tsx"),
    `
export default () => (
  <board width="60mm" height="40mm" routingDisabled>
    <resistor name="R1" resistance="10k" footprint="0603" pcbX={-20} pcbY={10} />
    <resistor name="R2" resistance="10k" footprint="0603" pcbX={20} pcbY={-10} />
  </board>
)
`,
  )

  const result = await runCommand(
    "tsci build board.tsx --pcb-png --pcb-svgs --focus R1 --padding 5 --px-per-mm 30 --show-pin-numbers --highlight-component R1",
  )

  expect(result.exitCode).toBe(0)
  const pcbPngPath = join(tmpDir, "dist", "board", "pcb.png")
  const pcbSvgPath = join(tmpDir, "dist", "board", "pcb.svg")
  expect(fs.existsSync(pcbPngPath)).toBe(true)
  expect(fs.existsSync(pcbSvgPath)).toBe(true)

  const dims = await readPngDimensions(pcbPngPath)
  // R1 (0603 ~1.6-2.5mm) + 5mm padding each side => ~11.6-12.5mm * 30 px/mm => ~350-380px (not 800x600)
  expect(dims.width).toBeGreaterThan(300)
  expect(dims.width).toBeLessThan(450)
  expect(dims.height).toBeGreaterThan(300)
  expect(dims.height).toBeLessThan(450)

  const svg = await Bun.file(pcbSvgPath).text()
  expect(svg).toContain('data-type="pcb_pad_pin_number"')
  expect(svg).toContain('data-highlight-component="R1"')
}, 120_000)

test("tsci snapshot supports --focus, --padding, --layer, and --show-pin-numbers with component-suffixed filename", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(
    join(tmpDir, "board.circuit.json"),
    JSON.stringify(largeBoardFixture),
  )

  const result = await runCommand(
    "tsci snapshot board.circuit.json --focus J1 --padding 4 --layer top --show-pin-numbers --update",
  )

  expect(result.exitCode).toBe(0)
  const focusedSnapPath = join(
    tmpDir,
    "__snapshots__",
    "board.circuit-top-J1.snap.svg",
  )
  const schematicSnapPath = join(
    tmpDir,
    "__snapshots__",
    "board.circuit-schematic.snap.svg",
  )
  expect(fs.existsSync(focusedSnapPath)).toBe(true)
  expect(fs.existsSync(schematicSnapPath)).toBe(false)
  expect(await Bun.file(focusedSnapPath).text()).toContain(
    'data-type="pcb_pad_pin_number"',
  )
}, 120_000)

test("tsci export rejects unknown focused components and incompatible formats with clear errors", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(
    join(tmpDir, "board.circuit.json"),
    JSON.stringify(largeBoardFixture),
  )

  const missingComp = await runCommand(
    `tsci export board.circuit.json -f pcb-svg --focus U99 -o ${join(tmpDir, "bad.svg")}`,
  )
  expect(missingComp.exitCode).not.toBe(0)
  expect(missingComp.stderr).toContain(
    'PCB component "U99" was not found. Available PCB components: J1, U1.',
  )

  const wrongFormat = await runCommand(
    `tsci export board.circuit.json -f schematic-svg --focus J1 -o ${join(tmpDir, "bad-sch.svg")}`,
  )
  expect(wrongFormat.exitCode).not.toBe(0)
  expect(wrongFormat.stderr).toContain("require --format pcb-svg or pcb-png")
}, 120_000)
