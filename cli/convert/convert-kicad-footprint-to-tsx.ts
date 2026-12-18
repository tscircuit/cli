import fs from "node:fs/promises"
import path from "node:path"
import { convertCircuitJsonToTscircuit } from "circuit-json-to-tscircuit"
import kleur from "kleur"
import ts from "typescript"
import { convertKicadFootprintToCircuitJson } from "./convert-kicad-footprint-to-circuit-json"

// Strict module bindings and the type imported by the generated TSX.
const reservedNames = new Set(
  `arguments await break case catch class const continue debugger default delete
  do else enum eval export extends false finally for function if implements
  import in instanceof interface let new null package private protected public
  return static super switch this throw true try typeof var void while with
  yield ChipProps`.split(/\s+/),
)

export function getDefaultComponentName(fileStem: string): string {
  let name = ""
  let needsSeparator = false
  for (const char of fileStem) {
    const code = char.codePointAt(0)!
    if (!ts.isIdentifierPart(code, ts.ScriptTarget.Latest)) {
      needsSeparator = name.length > 0
      continue
    }
    if (
      needsSeparator ||
      (!name && !ts.isIdentifierStart(code, ts.ScriptTarget.Latest))
    ) {
      name += "_"
    }
    name += char
    needsSeparator = false
  }
  if (!name) return "Component"
  return reservedNames.has(name) ? `_${name}` : name
}

export const convertKicadFootprintToTsx = async ({
  inputPath,
  name,
  output,
}: {
  inputPath: string
  name?: string
  output?: string
}) => {
  const circuitJson = await convertKicadFootprintToCircuitJson(inputPath)
  const outputBaseName = name ?? path.basename(inputPath, ".kicad_mod")
  const componentName = name ?? getDefaultComponentName(outputBaseName)
  const tsx = convertCircuitJsonToTscircuit(circuitJson, { componentName })
  const outputPath = output
    ? path.resolve(output)
    : path.join(path.dirname(inputPath), `${outputBaseName}.tsx`)

  await fs.writeFile(outputPath, tsx)
  console.log(kleur.green(`Converted ${outputPath}`))
}
