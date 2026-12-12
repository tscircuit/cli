import { convertCircuitJsonToTscircuit } from "circuit-json-to-tscircuit"
import kleur from "kleur"
import fs from "node:fs/promises"
import path from "node:path"
import ts from "typescript"
import { convertKicadFootprintToCircuitJson } from "./convert-kicad-footprint-to-circuit-json"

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
  const outputStem = name ?? path.basename(inputPath, ".kicad_mod")
  const componentName = name ?? inferComponentName(outputStem)
  const tsx = convertCircuitJsonToTscircuit(circuitJson, { componentName })
  const outputPath = output
    ? path.resolve(output)
    : path.join(path.dirname(inputPath), `${outputStem}.tsx`)

  await fs.writeFile(outputPath, tsx)
  console.log(kleur.green(`Converted ${outputPath}`))
}

const inferComponentName = (stem: string) => {
  const identifier = Array.from(stem, (character) =>
    ts.isIdentifierPart(character.codePointAt(0)!, ts.ScriptTarget.Latest)
      ? character
      : "_",
  ).join("")
  const firstCharacter = identifier.codePointAt(0)
  if (
    firstCharacter === undefined ||
    !ts.isIdentifierStart(firstCharacter, ts.ScriptTarget.Latest)
  ) {
    return `_${identifier}`
  }

  const token = ts
    .createScanner(
      ts.ScriptTarget.Latest,
      true,
      ts.LanguageVariant.Standard,
      identifier,
    )
    .scan()
  const isReserved =
    (token >= ts.SyntaxKind.FirstReservedWord &&
      token <= ts.SyntaxKind.LastFutureReservedWord) ||
    token === ts.SyntaxKind.AwaitKeyword ||
    identifier === "eval" ||
    identifier === "arguments"
  return isReserved ? `_${identifier}` : identifier
}
