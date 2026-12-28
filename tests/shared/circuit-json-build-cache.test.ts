import { expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import {
  addSourceFilesystemHashToCircuitJson,
  getCircuitJsonBuildOutputPath,
  getSourceFilesystemMd5Hash,
  readCurrentCircuitJsonBuild,
} from "lib/shared/circuit-json-build-cache"
import { temporaryDirectory } from "tempy"

test("source filesystem hash tracks source files and ignores build artifacts", () => {
  const projectDir = temporaryDirectory()
  const circuitPath = path.join(projectDir, "boards", "main.circuit.tsx")
  fs.mkdirSync(path.dirname(circuitPath), { recursive: true })
  fs.writeFileSync(path.join(projectDir, "package.json"), '{"name":"board"}')
  fs.writeFileSync(circuitPath, "export default () => <board />")

  const initialHash = getSourceFilesystemMd5Hash(circuitPath)

  fs.mkdirSync(path.join(projectDir, "dist", "boards", "main"), {
    recursive: true,
  })
  fs.writeFileSync(
    path.join(projectDir, "dist", "boards", "main", "circuit.json"),
    "[]",
  )
  fs.writeFileSync(path.join(projectDir, "boards", "main.circuit.json"), "[]")

  expect(getSourceFilesystemMd5Hash(circuitPath)).toBe(initialHash)
  expect(getCircuitJsonBuildOutputPath(circuitPath)).toBe(
    path.join(projectDir, "dist", "boards", "main", "circuit.json"),
  )

  const symbolPath = path.join(projectDir, "boards", "part.kicad_sym")
  fs.writeFileSync(symbolPath, "(kicad_symbol_lib (version 20211014))")
  const hashWithSymbol = getSourceFilesystemMd5Hash(circuitPath)
  expect(hashWithSymbol).not.toBe(initialHash)

  fs.writeFileSync(symbolPath, "(kicad_symbol_lib (version 20231120))")
  expect(getSourceFilesystemMd5Hash(circuitPath)).not.toBe(hashWithSymbol)

  fs.writeFileSync(circuitPath, "export default () => <board width={10} />")
  expect(getSourceFilesystemMd5Hash(circuitPath)).not.toBe(initialHash)
})

test("source filesystem hash differs for entry files that share a build output path", () => {
  const projectDir = temporaryDirectory()
  const circuitPath = path.join(projectDir, "index.circuit.tsx")
  const otherCircuitPath = path.join(projectDir, "index.tsx")
  fs.writeFileSync(path.join(projectDir, "package.json"), '{"name":"board"}')
  fs.writeFileSync(circuitPath, "export default () => <board />")
  fs.writeFileSync(otherCircuitPath, "export default () => <board />")

  expect(getCircuitJsonBuildOutputPath(otherCircuitPath)).toBe(
    getCircuitJsonBuildOutputPath(circuitPath),
  )
  expect(getSourceFilesystemMd5Hash(otherCircuitPath)).not.toBe(
    getSourceFilesystemMd5Hash(circuitPath),
  )
})

test.each([".glb", ".gltf", ".step"])(
  "source filesystem hash invalidates cached builds when a %s asset changes",
  (extension) => {
    const projectDir = temporaryDirectory()
    try {
      const circuitPath = path.join(projectDir, "index.circuit.tsx")
      const assetPath = path.join(projectDir, `model${extension}`)
      fs.writeFileSync(
        path.join(projectDir, "package.json"),
        '{"name":"board"}',
      )
      fs.writeFileSync(circuitPath, "export default () => <board />")
      fs.writeFileSync(assetPath, Buffer.from([0, 1, 2]))

      const initialHash = getSourceFilesystemMd5Hash(circuitPath)
      const outputPath = getCircuitJsonBuildOutputPath(circuitPath)
      fs.mkdirSync(path.dirname(outputPath), { recursive: true })
      fs.writeFileSync(
        outputPath,
        JSON.stringify(addSourceFilesystemHashToCircuitJson([], initialHash)),
      )
      expect(
        readCurrentCircuitJsonBuild({
          filePath: circuitPath,
          sourceFilesystemMd5Hash: initialHash,
        }),
      ).not.toBeNull()

      // Replace content in place without changing its filename or size.
      fs.writeFileSync(assetPath, Buffer.from([0, 1, 3]))
      const updatedHash = getSourceFilesystemMd5Hash(circuitPath)
      expect(updatedHash).not.toBe(initialHash)
      expect(
        readCurrentCircuitJsonBuild({
          filePath: circuitPath,
          sourceFilesystemMd5Hash: updatedHash,
        }),
      ).toBeNull()
    } finally {
      fs.rmSync(projectDir, { recursive: true, force: true })
    }
  },
)
