import { expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import { temporaryDirectory } from "tempy"
import {
  getCircuitJsonBuildOutputPath,
  getSourceFilesystemMd5Hash,
  isCompleteCircuitJsonBuild,
} from "lib/shared/circuit-json-build-cache"
import { getPlatformConfigWithCliDefaults } from "lib/shared/get-platform-config-with-cli-defaults"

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

test("a build is complete only with nothing disabled and no injected props", () => {
  const platformConfig = getPlatformConfigWithCliDefaults()

  expect(isCompleteCircuitJsonBuild({ platformConfig })).toBe(true)
  expect(
    isCompleteCircuitJsonBuild({
      platformConfig: { ...platformConfig, pcbDisabled: true },
    }),
  ).toBe(false)
  expect(
    isCompleteCircuitJsonBuild({
      platformConfig: { ...platformConfig, placementDrcChecksDisabled: true },
    }),
  ).toBe(false)
  expect(
    isCompleteCircuitJsonBuild({
      platformConfig,
      injectedProps: { name: "R1" },
    }),
  ).toBe(false)
})
