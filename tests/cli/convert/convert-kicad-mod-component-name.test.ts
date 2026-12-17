import { expect, test } from "bun:test"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import {
  convertKicadFootprintToTsx,
  getDefaultComponentName,
} from "cli/convert/convert-kicad-footprint-to-tsx"
import { temporaryDirectoryTask } from "tempy"
import ts from "typescript"

test("derive valid identifiers from KiCad stems", () => {
  for (const [stem, expected] of [
    ["MountingSlot", "MountingSlot"],
    ["R_01005_0402Metric", "R_01005_0402Metric"],
    ["ΩPart", "ΩPart"],
    ["_A__B_", "_A__B_"],
    ["Mounting-Slot", "Mounting_Slot"],
    ["PinHeader_1x02_P2.54mm_Vertical", "PinHeader_1x02_P2_54mm_Vertical"],
    [" (A) --.. B!", "A_B"],
    ["0402", "_0402"],
    ["0402-Metric", "_0402_Metric"],
    ["\u0301A", "_\u0301A"],
    ["---", "Component"],
    ["--class--", "_class"],
  ]) {
    expect(getDefaultComponentName(stem)).toBe(expected)
  }
})

test("avoid reserved bindings and the generated ChipProps import", () => {
  for (const name of [
    "arguments",
    "await",
    "eval",
    "let",
    "default",
    "export",
    "interface",
    "implements",
    "package",
    "private",
    "protected",
    "public",
    "static",
    "yield",
    "class",
    "ChipProps",
  ]) {
    expect(getDefaultComponentName(name)).toBe(`_${name}`)
  }
})

test("convertKicadFootprintToTsx writes valid TSX for edge-case filenames", async () => {
  await temporaryDirectoryTask(async (dir) => {
    for (const stem of [
      "Mounting-Slot",
      "0402",
      "0402-Metric",
      "PinHeader_1x02_P2.54mm_Vertical",
      "ChipProps",
      "default",
      "class",
      "ΩPart",
      "---",
    ]) {
      const inputPath = path.join(dir, `${stem}.kicad_mod`)
      await writeFile(
        inputPath,
        `(footprint "${stem}" (layer "F.Cu") (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu")))`,
      )
      await convertKicadFootprintToTsx({ inputPath })
      const file = path.join(dir, `${stem}.tsx`)
      const tsx = await readFile(file, "utf8")
      expect(tsx).toContain(`export const ${getDefaultComponentName(stem)} =`)
      const source = ts.createSourceFile(file, tsx, ts.ScriptTarget.Latest)
      expect(source).toHaveProperty("parseDiagnostics", [])
      new Bun.Transpiler({ loader: "tsx" }).transformSync(tsx)
    }
  })
})
