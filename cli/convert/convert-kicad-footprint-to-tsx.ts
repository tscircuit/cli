import kleur from "kleur"
import fs from "node:fs/promises"
import path from "node:path"
import { convertCircuitJsonToTscircuit } from "circuit-json-to-tscircuit"
import { KicadFootprintToCircuitJsonConverter } from "kicad-to-circuit-json"

export const convertKicadFootprintToTsx = async ({
  inputPath,
  name,
  output,
}: {
  inputPath: string
  name?: string
  output?: string
}) => {
  const converter = new KicadFootprintToCircuitJsonConverter()
  converter.addFile(
    path.basename(inputPath),
    await fs.readFile(inputPath, "utf-8"),
  )
  converter.runUntilFinished()
  const componentName = name ?? path.basename(inputPath, ".kicad_mod")
  const tsx = convertCircuitJsonToTscircuit(converter.getOutput(), {
    componentName,
    referenceTextBindings: converter.getReferenceTextBindings(),
  })
  const outputPath = output
    ? path.resolve(output)
    : path.join(path.dirname(inputPath), `${componentName}.tsx`)

  await fs.writeFile(outputPath, tsx)
  console.log(kleur.green(`Converted ${outputPath}`))
}
