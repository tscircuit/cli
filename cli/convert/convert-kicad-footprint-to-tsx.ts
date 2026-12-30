import fs from "node:fs/promises"
import path from "node:path"
import { convertCircuitJsonToTscircuit } from "circuit-json-to-tscircuit"
import kleur from "kleur"
import { convertKicadFootprintContent } from "./convert-kicad-footprint-to-circuit-json"

// Match only the first two arguments of text fields, skipping unrelated
// quoted strings so examples inside descriptions cannot become bindings.
const quoted = /"(?:\\.|[^"\\])*"/.source
const atom = `(?:${quoted}|[^\\s()"]+)`
const textField = new RegExp(
  String.raw`${quoted}|(\(\s*(fp_text|property)\s+(${atom})\s+)(${atom})`,
  "g",
)

// KiCad variable expansion would otherwise make references indistinguishable
// from ordinary user text with the same value.
const markReferences = (source: string, marker: string) =>
  source.replace(textField, (match, prefix, field, key, value) => {
    if (!prefix) return match
    const role = key.replace(/^"|"$/g, "")
    if (role === (field === "fp_text" ? "reference" : "Reference")) {
      return `${prefix}"${marker}"`
    }
    return prefix + value.replace(/%R|\$\{REFERENCE\}/g, marker)
  })

const generateFootprintTsx = (
  inputPath: string,
  source: string,
  componentName: string,
) => {
  const marker = crypto.randomUUID()
  const circuitJson = convertKicadFootprintContent(
    inputPath,
    markReferences(source, marker),
  )
  // The TSX converter only accepts literal text. Give each dynamic label
  // a unique attribute value so only that attribute becomes an expression.
  const bindings = new Map<string, string>()
  for (const element of circuitJson) {
    if (
      element.type !== "pcb_silkscreen_text" &&
      element.type !== "pcb_fabrication_note_text" &&
      element.type !== "pcb_copper_text"
    ) {
      continue
    }
    if (!element.text.includes(marker)) continue
    const parts = element.text.split(marker)
    const expression = parts
      .flatMap((part, i) => [
        ...(i ? ['(props.name ?? "REF**")'] : []),
        ...(part ? [JSON.stringify(part)] : []),
      ])
      .join(" + ")
    element.text = `${marker}-${bindings.size}`
    bindings.set(element.text, expression)
  }
  let tsx = convertCircuitJsonToTscircuit(circuitJson, { componentName })
  for (const [id, expression] of bindings) {
    tsx = tsx.replace(`text="${id}"`, () => `text={${expression}}`)
  }
  return tsx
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
  const source = await fs.readFile(inputPath, "utf-8")
  const componentName = name ?? path.basename(inputPath, ".kicad_mod")
  const tsx = generateFootprintTsx(inputPath, source, componentName)
  const outputPath = output
    ? path.resolve(output)
    : path.join(path.dirname(inputPath), `${componentName}.tsx`)

  await fs.writeFile(outputPath, tsx)
  console.log(kleur.green(`Converted ${outputPath}`))
}
