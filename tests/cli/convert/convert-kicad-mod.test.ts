import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { test, expect } from "bun:test"
import { writeFile, readFile } from "node:fs/promises"
import path from "node:path"
import { toValidTsxComponentName } from "../../../cli/convert/to-valid-tsx-component-name"

const kicadMod = `
(footprint "R_01005_0402Metric"
	(version 20260206)
	(generator "kicad-footprint-generator")
	(layer "F.Cu")
	(descr "Resistor SMD 01005 (0402 Metric), square (rectangular) end terminal, IPC-7351 nominal, (Body size source: http://www.vishay.com/docs/20056/crcw01005e3.pdf)")
	(tags "resistor")
	(property "Reference" "REF**"
		(at 0 -1 0)
		(layer "F.SilkS")
		(effects
			(font
				(size 1 1)
				(thickness 0.15)
			)
		)
	)
	(property "Value" "R_01005_0402Metric"
		(at 0 1 0)
		(layer "F.Fab")
		(effects
			(font
				(size 1 1)
				(thickness 0.15)
			)
		)
	)
	(property "KiLib_Generator" "SMD_2terminal_chip_molded"
		(at 0 0 0)
		(layer "F.SilkS")
		(hide yes)
		(effects
			(font
				(size 1 1)
				(thickness 0.15)
			)
		)
	)
	(attr smd)
	(duplicate_pad_numbers_are_jumpers no)
	(fp_rect
		(start -0.6 -0.3)
		(end 0.6 0.3)
		(stroke
			(width 0.05)
			(type solid)
		)
		(fill no)
		(layer "F.CrtYd")
	)
	(fp_rect
		(start -0.2 -0.1)
		(end 0.2 0.1)
		(stroke
			(width 0.1)
			(type solid)
		)
		(fill no)
		(layer "F.Fab")
	)
	(fp_text user "REFERENCE"
		(at 0 -0.62 0)
		(layer "F.Fab")
		(effects
			(font
				(size 0.25 0.25)
				(thickness 0.04)
			)
		)
	)
	(pad "" smd roundrect
		(at -0.275 0)
		(size 0.27 0.27)
		(layers "F.Paste")
		(roundrect_rratio 0.25)
	)
	(pad "" smd roundrect
		(at 0.275 0)
		(size 0.27 0.27)
		(layers "F.Paste")
		(roundrect_rratio 0.25)
	)
	(pad "1" smd roundrect
		(at -0.25 0)
		(size 0.4 0.3)
		(layers "F.Cu" "F.Mask")
		(roundrect_rratio 0.25)
	)
	(pad "2" smd roundrect
		(at 0.25 0)
		(size 0.4 0.3)
		(layers "F.Cu" "F.Mask")
		(roundrect_rratio 0.25)
	)
	(embedded_fonts no)
)

`

test("convert kicad_mod to tsx", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const modPath = path.join(tmpDir, "R_01005_0402Metric.kicad_mod")
  await writeFile(modPath, kicadMod)

  const { stdout, stderr } = await runCommand(`tsci convert ${modPath}`)
  expect(stderr).toBe("")
  expect(stdout).toContain("Converted")

  const tsxPath = path.join(tmpDir, "R_01005_0402Metric.tsx")
  const tsx = await readFile(tsxPath, "utf-8")
  expect(tsx).toContain("export const R_01005_0402Metric")
})

const mountingSlotKicadMod = `
(footprint "MountingSlotControl"
  (version 20240108)
  (generator pcbnew)
  (layer "F.Cu")
  (pad "" np_thru_hole circle
    (at 0 0)
    (size 1 1)
    (drill 1)
    (layers "*.Cu" "*.Mask"))
  (pad "" np_thru_hole oval
    (at 5 0)
    (size 2.5 1)
    (drill oval 2.5 1)
    (layers "*.Cu" "*.Mask")))
`

test("toValidTsxComponentName sanitizes non-identifiers, leading digits, and reserved words while preserving valid identifiers", () => {
  expect(toValidTsxComponentName("R_01005_0402Metric")).toBe(
    "R_01005_0402Metric",
  )
  expect(toValidTsxComponentName("MountingSlot")).toBe("MountingSlot")
  expect(toValidTsxComponentName("pinLabels")).toBe("pinLabels")
  expect(toValidTsxComponentName("footprint")).toBe("footprint")
  expect(toValidTsxComponentName("Mounting-Slot")).toBe("Mounting_Slot")
  expect(toValidTsxComponentName("SOIC-8_3.9x4.9mm_P1.27mm")).toBe(
    "SOIC_8_3_9x4_9mm_P1_27mm",
  )
  expect(toValidTsxComponentName("0402")).toBe("_0402")
  expect(toValidTsxComponentName("1206-LED")).toBe("_1206_LED")
  expect(toValidTsxComponentName("2.54mm-Slot")).toBe("_2_54mm_Slot")
  expect(toValidTsxComponentName("class")).toBe("_class")
  expect(toValidTsxComponentName("default")).toBe("_default")
  expect(toValidTsxComponentName("function")).toBe("_function")
  expect(toValidTsxComponentName("import")).toBe("_import")
  expect(toValidTsxComponentName("await")).toBe("_await")
  expect(toValidTsxComponentName("eval")).toBe("_eval")
  expect(toValidTsxComponentName("arguments")).toBe("_arguments")
  expect(toValidTsxComponentName("my part")).toBe("my_part")
  expect(toValidTsxComponentName("Ω-shunt")).toBe("Ω_shunt")
  expect(toValidTsxComponentName("A\u088F")).toBe("A_")
})

test.each([
  ["Mounting-Slot", "Mounting_Slot", mountingSlotKicadMod],
  ["0402-Metric", "_0402_Metric", kicadMod],
  ["class", "_class", kicadMod],
  ["pinLabels", "pinLabels", kicadMod],
  ["footprint", "footprint", kicadMod],
])(
  "convert %s.kicad_mod writes original stem and valid buildable TSX export %s",
  async (stem, expectedExport, fixture) => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    const modPath = path.join(tmpDir, `${stem}.kicad_mod`)
    await writeFile(modPath, fixture)

    const { exitCode, stderr } = await runCommand(`tsci convert ${modPath}`)

    expect(exitCode).toBe(0)
    expect(stderr).toBe("")
    const tsxPath = path.join(tmpDir, `${stem}.tsx`)
    const tsx = await readFile(tsxPath, "utf-8")
    expect(tsx).toContain(`export const ${expectedExport} =`)
    expect(() =>
      new Bun.Transpiler({ loader: "tsx" }).transformSync(tsx),
    ).not.toThrow()

    const bundleResult = await Bun.build({
      entrypoints: [tsxPath],
      outdir: path.join(tmpDir, `dist-${expectedExport}`),
      external: ["tscircuit", "react/jsx-runtime", "react/jsx-dev-runtime"],
    })
    expect(bundleResult.success).toBe(true)
  },
)

test.each(["kicad_mod", "KICAD_MOD", "KiCad_Mod"])(
  "convert Mounting-Slot.%s normalizes case-insensitive extension and writes Mounting-Slot.tsx with Mounting_Slot export",
  async (extension) => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    const modPath = path.join(tmpDir, `Mounting-Slot.${extension}`)
    await writeFile(modPath, mountingSlotKicadMod)

    const { exitCode, stderr } = await runCommand(`tsci convert ${modPath}`)

    expect(exitCode).toBe(0)
    expect(stderr).toBe("")
    const tsxPath = path.join(tmpDir, "Mounting-Slot.tsx")
    const tsx = await readFile(tsxPath, "utf-8")
    expect(tsx).toContain("export const Mounting_Slot =")
    expect(() =>
      new Bun.Transpiler({ loader: "tsx" }).transformSync(tsx),
    ).not.toThrow()
  },
)

test("convert a kicad_mod using explicit --name (valid and hyphenated)", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const modPath = path.join(tmpDir, "Mounting-Slot.kicad_mod")
  await writeFile(modPath, mountingSlotKicadMod)

  const validRes = await runCommand(
    `tsci convert ${modPath} --name MountingSlot`,
  )
  expect(validRes.exitCode).toBe(0)
  expect(validRes.stderr).toBe("")
  const validTsx = await readFile(
    path.join(tmpDir, "MountingSlot.tsx"),
    "utf-8",
  )
  expect(validTsx).toContain("export const MountingSlot =")
  expect(() =>
    new Bun.Transpiler({ loader: "tsx" }).transformSync(validTsx),
  ).not.toThrow()

  const hyphenRes = await runCommand(`tsci convert ${modPath} --name My-Part`)
  expect(hyphenRes.exitCode).toBe(0)
  expect(hyphenRes.stderr).toBe("")
  const hyphenTsx = await readFile(path.join(tmpDir, "My-Part.tsx"), "utf-8")
  expect(hyphenTsx).toContain("export const My_Part =")
  expect(() =>
    new Bun.Transpiler({ loader: "tsx" }).transformSync(hyphenTsx),
  ).not.toThrow()
})

test("convert kicad_mod to a footprinter string", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const modPath = path.join(tmpDir, "R_01005_0402Metric.kicad_mod")
  await writeFile(modPath, kicadMod)

  const { stdout, stderr, exitCode } = await runCommand(
    `tsci convert ${modPath} --footprinter`,
  )

  expect(exitCode).toBe(0)
  expect(stderr).toBe("")
  expect(stdout).toContain("Copper IoU:")
  expect(stdout).toMatch(/(?:res|cap|01005|0402)/)
})

test("convert a TSX component to a footprinter string with --footprinter", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const componentPath = path.join(tmpDir, "TestResistor.tsx")
  await writeFile(
    componentPath,
    `
export default () => (
  <resistor
    name="R1"
    resistance="1k"
    footprint="res_p1.3mm_pw0.55mm_ph0.7mm"
  />
)
`,
  )

  const { stdout, stderr, exitCode } = await runCommand(
    `tsci convert ${componentPath} --footprinter`,
  )

  expect(exitCode).toBe(0)
  expect(stderr).toBe("")
  expect(stdout).toContain("res_p1.3mm_pw0.55mm_ph0.7mm")
  expect(stdout).toContain("Copper IoU: 100.00%")
})

test("convert rejects TSX footprinter discovery without --footprinter", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const componentPath = path.join(tmpDir, "TestResistor.tsx")
  await writeFile(componentPath, "export default () => <resistor />")

  const { stderr, exitCode } = await runCommand(`tsci convert ${componentPath}`)

  expect(exitCode).toBe(1)
  expect(stderr).toContain("Use --footprinter")
})
