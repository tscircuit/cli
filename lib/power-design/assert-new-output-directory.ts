import { existsSync } from "node:fs"
import path from "node:path"

export function assertNewOutputDirectory(outputDir: string) {
  if (existsSync(path.resolve(outputDir)))
    throw new Error(
      `Destination already exists: ${outputDir}. Choose another --output directory.`,
    )
}
