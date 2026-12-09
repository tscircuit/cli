import { expect, test } from "bun:test"
import fs from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { DevServer } from "cli/dev/DevServer"
import getPort from "get-port"
import { getOrGenerateCircuitJson } from "lib/shared/get-or-generate-circuit-json"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const waitForCondition = async (
  predicate: () => Promise<boolean> | boolean,
  timeoutMs = 20_000,
) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await predicate()) return
    await Bun.sleep(100)
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`)
}

test("DevServer with writeOutputs writes dist/<board>/circuit.json, updates on edits, and satisfies getOrGenerateCircuitJson cache", async () => {
  const { tmpDir } = await getCliTestFixture()
  const entryPath = path.join(tmpDir, "my-board.circuit.tsx")
  const helperPath = path.join(tmpDir, "values.ts")
  const outputPath = path.join(tmpDir, "dist", "my-board", "circuit.json")

  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await writeFile(helperPath, `export const RESISTANCE = "1k"\n`)
  await writeFile(
    entryPath,
    `
import { RESISTANCE } from "./values"

export default () => (
  <board width="10mm" height="10mm" routingDisabled>
    <resistor name="R1" resistance={RESISTANCE} footprint="0402" />
  </board>
)
`,
  )

  // Also place a dependency with dist/index.js to ensure dist/** ignore only ignores project root dist/
  const depDistDir = path.join(tmpDir, "node_modules", "custom-dep", "dist")
  await mkdir(depDistDir, { recursive: true })
  await writeFile(
    path.join(tmpDir, "node_modules", "custom-dep", "package.json"),
    JSON.stringify({
      name: "custom-dep",
      version: "1.0.0",
      main: "./dist/index.js",
    }),
  )
  await writeFile(path.join(depDistDir, "index.js"), "export const x = 1;\n")

  const port = await getPort()
  const devServer = new DevServer({
    port,
    componentFilePath: entryPath,
    projectDir: tmpDir,
    writeOutputs: true,
  })

  try {
    await devServer.start()
    await devServer.waitForOutputs()

    expect(fs.existsSync(outputPath)).toBe(true)
    const initialJson = JSON.parse(await readFile(outputPath, "utf-8"))
    const initialResistor = initialJson.find(
      (el: any) => el.type === "source_component" && el.name === "R1",
    )
    expect(initialResistor?.resistance).toBe(1000)

    // Ensure generated dist/circuit.json was NOT uploaded to the file server
    const { file_list } = (await devServer.fsKy
      .get("api/files/list")
      .json()) as { file_list: Array<{ file_path: string }> }
    const uploadedPaths = file_list.map((f) =>
      f.file_path.replaceAll("\\", "/"),
    )
    expect(uploadedPaths).not.toContain("dist/my-board/circuit.json")

    // Verify getOrGenerateCircuitJson (used by `tsci export`) reuses the built output without a second build
    const cached = await getOrGenerateCircuitJson({
      filePath: entryPath,
      projectDir: tmpDir,
    })
    expect(cached.cacheHit).toBe(true)

    // Update imported local helper file to verify fresh ESM evaluation on rebuild
    await writeFile(helperPath, `export const RESISTANCE = "4.7k"\n`)
    await devServer.handleFileChangedOnFilesystem(helperPath)
    await devServer.waitForOutputs()

    const updatedJson = JSON.parse(await readFile(outputPath, "utf-8"))
    const updatedResistor = updatedJson.find(
      (el: any) => el.type === "source_component" && el.name === "R1",
    )
    expect(updatedResistor?.resistance).toBe(4700)

    // Simulate a temporary broken edit followed by recovery; dev server must stay alive
    await writeFile(helperPath, `export const RESISTANCE = (\n`)
    await devServer.handleFileChangedOnFilesystem(helperPath)
    await devServer.waitForOutputs()

    await writeFile(helperPath, `export const RESISTANCE = "10k"\n`)
    await devServer.handleFileChangedOnFilesystem(helperPath)
    await devServer.waitForOutputs()

    const recoveredJson = JSON.parse(await readFile(outputPath, "utf-8"))
    const recoveredResistor = recoveredJson.find(
      (el: any) => el.type === "source_component" && el.name === "R1",
    )
    expect(recoveredResistor?.resistance).toBe(10_000)

    // Simulate browser-initiated file update on file server
    await devServer.fsKy.post("api/files/upsert", {
      json: {
        file_path: "values.ts",
        text_content: `export const RESISTANCE = "22k"\n`,
      },
    })
    await waitForCondition(async () => {
      const json = JSON.parse(await readFile(outputPath, "utf-8"))
      const r1 = json.find(
        (el: any) => el.type === "source_component" && el.name === "R1",
      )
      return r1?.resistance === 22_000
    })
  } finally {
    await devServer.stop()
  }
}, 45_000)

test("tsci dev --write-outputs CLI flag writes circuit.json and updates on save", async () => {
  const { tmpDir, startCommand } = await getCliTestFixture()
  const entryPath = path.join(tmpDir, "index.circuit.tsx")
  const outputPath = path.join(tmpDir, "dist", "index", "circuit.json")

  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await writeFile(
    entryPath,
    `
export default () => (
  <board width="10mm" height="10mm" routingDisabled>
    <capacitor name="C1" capacitance="100nF" footprint="0402" />
  </board>
)
`,
  )

  const port = await getPort()
  startCommand(`tsci dev index.circuit.tsx --port ${port} --write-outputs`)

  await waitForCondition(() => fs.existsSync(outputPath), 25_000)
  const firstJson = JSON.parse(await readFile(outputPath, "utf-8"))
  expect(
    firstJson.some(
      (el: any) => el.type === "source_component" && el.name === "C1",
    ),
  ).toBe(true)

  await writeFile(
    entryPath,
    `
export default () => (
  <board width="10mm" height="10mm" routingDisabled>
    <capacitor name="C2" capacitance="1uF" footprint="0603" />
  </board>
)
`,
  )

  await waitForCondition(async () => {
    try {
      const nextJson = JSON.parse(await readFile(outputPath, "utf-8"))
      return nextJson.some(
        (el: any) => el.type === "source_component" && el.name === "C2",
      )
    } catch {
      return false
    }
  }, 25_000)
}, 60_000)
