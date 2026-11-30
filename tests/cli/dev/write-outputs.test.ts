import { expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import { DevServer } from "cli/dev/DevServer"
import getPort from "get-port"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const waitForCondition = async (
  predicate: () => boolean,
  timeoutMs = 15_000,
  intervalMs = 100,
) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`)
}

test("DevServer with writeOutputs=true writes and updates dist/<board>/circuit.json without loop", async () => {
  const fixture = await getCliTestFixture({ skipSkillSetup: true })
  const port = await getPort()
  const entryFile = path.join(fixture.tmpDir, "index.circuit.tsx")
  const circuitJsonPath = path.join(
    fixture.tmpDir,
    "dist",
    "index",
    "circuit.json",
  )

  fs.writeFileSync(
    entryFile,
    `
export default () => (
  <board width="10mm" height="10mm">
    <resistor name="R1" resistance="1k" footprint="0402" pcbX={0} pcbY={0} />
  </board>
)
`,
    "utf-8",
  )
  fs.writeFileSync(
    path.join(fixture.tmpDir, "package.json"),
    JSON.stringify({ name: "write-outputs-test", version: "1.0.0" }),
    "utf-8",
  )
  fs.mkdirSync(path.join(fixture.tmpDir, "node_modules"), { recursive: true })
  fs.symlinkSync(
    path.resolve("node_modules/react"),
    path.join(fixture.tmpDir, "node_modules/react"),
    "junction",
  )

  const devServer = new DevServer({
    port,
    componentFilePath: entryFile,
    projectDir: fixture.tmpDir,
    writeOutputs: true,
  })

  await devServer.start()

  try {
    expect(fs.existsSync(circuitJsonPath)).toBe(true)
    const initialJson = JSON.parse(fs.readFileSync(circuitJsonPath, "utf-8"))
    expect(Array.isArray(initialJson)).toBe(true)
    const initialR1 = initialJson.find(
      (el: any) => el.type === "source_component" && el.name === "R1",
    )
    expect(initialR1).toBeDefined()
    expect(initialR1.resistance).toBe(1000)

    // Modify the circuit source and confirm dist/index/circuit.json updates automatically
    fs.writeFileSync(
      entryFile,
      `
export default () => (
  <board width="10mm" height="10mm">
    <resistor name="R1" resistance="4.7k" footprint="0402" pcbX={-2} pcbY={0} />
    <capacitor name="C1" capacitance="100nF" footprint="0402" pcbX={2} pcbY={0} />
  </board>
)
`,
      "utf-8",
    )

    await waitForCondition(() => {
      if (!fs.existsSync(circuitJsonPath)) return false
      try {
        const parsed = JSON.parse(fs.readFileSync(circuitJsonPath, "utf-8"))
        if (!Array.isArray(parsed)) return false
        const r1 = parsed.find(
          (el: any) => el.type === "source_component" && el.name === "R1",
        )
        const c1 = parsed.find(
          (el: any) => el.type === "source_component" && el.name === "C1",
        )
        return r1?.resistance === 4700 && Boolean(c1)
      } catch {
        return false
      }
    })

    const stableMtime = fs.statSync(circuitJsonPath).mtimeMs
    await new Promise((resolve) => setTimeout(resolve, 450))
    expect(fs.statSync(circuitJsonPath).mtimeMs).toBe(stableMtime)
  } finally {
    await devServer.stop()
  }
}, 30_000)

test("DevServer without writeOutputs does not write dist/circuit.json", async () => {
  const fixture = await getCliTestFixture({ skipSkillSetup: true })
  const port = await getPort()
  const entryFile = path.join(fixture.tmpDir, "index.circuit.tsx")

  fs.writeFileSync(
    entryFile,
    `
export default () => (
  <board width="10mm" height="10mm">
    <resistor name="R1" resistance="1k" footprint="0402" pcbX={0} pcbY={0} />
  </board>
)
`,
    "utf-8",
  )
  fs.writeFileSync(
    path.join(fixture.tmpDir, "package.json"),
    JSON.stringify({ name: "no-write-outputs-test", version: "1.0.0" }),
    "utf-8",
  )

  const devServer = new DevServer({
    port,
    componentFilePath: entryFile,
    projectDir: fixture.tmpDir,
  })

  await devServer.start()
  try {
    expect(fs.existsSync(path.join(fixture.tmpDir, "dist"))).toBe(false)
  } finally {
    await devServer.stop()
  }
}, 20_000)
