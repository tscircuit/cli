import { expect, test } from "bun:test"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { getLocalFileDependencies } from "../../lib/dependency-analysis/getLocalFileDependencies"

test("resolves directory index files and sibling module files instead of raw directory paths", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsci-local-deps-"))
  try {
    const componentsDir = path.join(tempDir, "components")
    fs.mkdirSync(componentsDir)
    const indexTsxPath = path.join(componentsDir, "index.tsx")
    fs.writeFileSync(indexTsxPath, "export const Chip = () => null\n")

    const helpersDir = path.join(tempDir, "helpers")
    fs.mkdirSync(helpersDir)
    const helpersFilePath = path.join(tempDir, "helpers.ts")
    fs.writeFileSync(helpersFilePath, "export const resistance = 1000\n")

    const directCssPath = path.join(tempDir, "styles.css")
    fs.writeFileSync(directCssPath, ".board {}\n")

    const entryPath = path.join(tempDir, "board.tsx")
    fs.writeFileSync(
      entryPath,
      [
        'import { Chip } from "./components"',
        'export { resistance } from "./helpers"',
        'import "./styles.css"',
        "export default () => <Chip />",
      ].join("\n"),
    )

    expect(getLocalFileDependencies(entryPath)).toEqual([
      indexTsxPath,
      helpersFilePath,
      directCssPath,
    ])
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})
