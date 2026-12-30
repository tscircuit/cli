import { expect, test } from "bun:test"
import { symlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const circuitCode = `
export default () => (
  <board width="10mm" height="10mm">
    <resistor resistance="1k" footprint="0402" name="R1" schX={3} pcbX={-3} />
    <capacitor capacitance="1000pF" footprint="0402" name="C1" schX={3} pcbX={3} />
    <trace from=".R1 > .pin1" to=".C1 > .pin1" />
  </board>
)`

test("build with --ci logs running async effect names to stdout in the worker heartbeat log messages", async () => {
  let lookups = 0
  const supplier = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch() {
      lookups++
      await Bun.sleep(500)
      return Response.json({ resistors: [], capacitors: [], components: [] })
    },
  })
  try {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { TSCIRCUIT_JLCSEARCH_BASE_URL: supplier.url.origin },
      preload: path.resolve("tests/fixtures/fast-heartbeat-preload.ts"),
    })
    await symlink(
      path.resolve("node_modules"),
      path.join(tmpDir, "node_modules"),
      "junction",
    )
    const indexCircuitPath = path.join(tmpDir, "index.circuit.tsx")
    await writeFile(indexCircuitPath, circuitCode)
    await writeFile(path.join(tmpDir, "package.json"), "{}")
    await writeFile(
      path.join(tmpDir, "tscircuit.config.json"),
      JSON.stringify({
        mainEntrypoint: "./index.circuit.tsx",
        build: { glbs: true, previewImages: true },
      }),
    )

    const { stdout, exitCode } = await runCommand(
      `tsci build --ci --concurrency 2`,
    )

    expect(lookups).toBeGreaterThan(0)
    expect(exitCode).toBe(0)
    expect(stdout).toContain("status=waiting on get-supplier-part-numbers…")
  } finally {
    supplier.stop(true)
  }
}, 60_000)
