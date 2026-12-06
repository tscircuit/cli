import { expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import getPort from "get-port"
import { DevServer } from "cli/dev/DevServer"
import { DevOutputWriter } from "lib/dev/dev-output-writer"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const waitForCondition = async (
  predicate: () => boolean,
  timeoutMs = 20_000,
  intervalMs = 100,
) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  throw new Error(`Condition not met within ${timeoutMs}ms`)
}

test("tsci dev --help documents --write-outputs", async () => {
  const { runCommand } = await getCliTestFixture()
  const { stdout, exitCode } = await runCommand("tsci dev --help")
  expect(exitCode).toBe(0)
  expect(stdout).toContain("--write-outputs")
})

test("DevServer with writeOutputs writes dist/<board>/circuit.json on startup and updates on edits without looping", async () => {
  const fixture = await getCliTestFixture()
  const devServerPort = await getPort()

  const srcDir = path.join(fixture.tmpDir, "src")
  fs.mkdirSync(srcDir, { recursive: true })

  await Bun.write(
    path.join(fixture.tmpDir, "package.json"),
    JSON.stringify({ name: "dev-write-outputs-test", private: true }),
  )

  await Bun.write(
    path.join(fixture.tmpDir, "tscircuit.config.json"),
    JSON.stringify({
      build: {
        routingDisabled: true,
      },
    }),
  )

  const manualEditsPath = path.join(srcDir, "manual-edits.json")
  await Bun.write(
    manualEditsPath,
    JSON.stringify({
      pcb_placements: [
        {
          selector: "R1",
          center: { x: 2, y: 0 },
          relative_to: "group_center",
        },
      ],
    }),
  )

  const entryPath = path.join(srcDir, "main.board.tsx")
  await Bun.write(
    entryPath,
    `/** @jsxRuntime classic */
    /** @jsx React.createElement */
    import manualEdits from "./manual-edits.json"
    export default () => (
      <board width="20mm" height="20mm" manualEdits={manualEdits}>
        <resistor name="R1" resistance="1k" footprint="0402" />
      </board>
    )
    `,
  )

  // Launch with projectDir set to src/ (like running \`tsci dev main.board.tsx --write-outputs\` from src/)
  const devServer = new DevServer({
    port: devServerPort,
    componentFilePath: entryPath,
    projectDir: srcDir,
    writeOutputs: true,
  })

  const expectedOutputPath = path.join(
    fixture.tmpDir,
    "dist",
    "src",
    "main",
    "circuit.json",
  )

  try {
    await devServer.start()

    await waitForCondition(() => fs.existsSync(expectedOutputPath), 20_000)

    const initialCircuitJson = JSON.parse(
      fs.readFileSync(expectedOutputPath, "utf-8"),
    ) as Array<Record<string, any>>
    const initialR1 = initialCircuitJson.find(
      (e) => e.type === "source_component" && e.name === "R1",
    )
    expect(initialR1?.resistance).toBe(1000)

    // Verify manual-edits.json change triggers a rebuild (even though manual-edits upload is skipped)
    await Bun.write(
      manualEditsPath,
      JSON.stringify({
        pcb_placements: [
          {
            selector: "R1",
            center: { x: 5, y: 1 },
            relative_to: "group_center",
          },
        ],
      }),
    )

    await waitForCondition(() => {
      try {
        const cj = JSON.parse(
          fs.readFileSync(expectedOutputPath, "utf-8"),
        ) as Array<Record<string, any>>
        const pcbComp = cj.find((e) => e.type === "pcb_component")
        return pcbComp?.center?.x === 5 && pcbComp?.center?.y === 1
      } catch {
        return false
      }
    }, 20_000)

    // Edit board source and verify circuit.json updates to new resistance value
    await Bun.write(
      entryPath,
      `/** @jsxRuntime classic */
      /** @jsx React.createElement */
      import manualEdits from "./manual-edits.json"
      export default () => (
        <board width="20mm" height="20mm" manualEdits={manualEdits}>
          <resistor name="R1" resistance="4.7k" footprint="0402" />
        </board>
      )
      `,
    )

    await waitForCondition(() => {
      try {
        const cj = JSON.parse(
          fs.readFileSync(expectedOutputPath, "utf-8"),
        ) as Array<Record<string, any>>
        const r1 = cj.find(
          (e) => e.type === "source_component" && e.name === "R1",
        )
        return r1?.resistance === 4700
      } catch {
        return false
      }
    }, 20_000)
  } finally {
    await devServer.stop()
  }
}, 45_000)

test("DevOutputWriter completes when entrypoint leaves an open timer and preserves explicit dist targets", async () => {
  const fixture = await getCliTestFixture()
  await Bun.write(
    path.join(fixture.tmpDir, "package.json"),
    JSON.stringify({ name: "dev-output-timer-test", private: true }),
  )

  const timerEntryPath = path.join(fixture.tmpDir, "timer.board.tsx")
  await Bun.write(
    timerEntryPath,
    `/** @jsxRuntime classic */
    /** @jsx React.createElement */
    setInterval(() => {}, 60_000)
    export default () => (
      <board width="10mm" height="10mm">
        <resistor name="R1" resistance="10k" footprint="0402" />
      </board>
    )
    `,
  )

  const writer = new DevOutputWriter({ componentFilePath: timerEntryPath })
  try {
    await writer.scheduleBuild()
    expect(fs.existsSync(writer.outputPath)).toBe(true)
    const built = JSON.parse(
      fs.readFileSync(writer.outputPath, "utf-8"),
    ) as Array<Record<string, any>>
    expect(
      built.find((e) => e.type === "source_component" && e.name === "R1")
        ?.resistance,
    ).toBe(10_000)
  } finally {
    await writer.stop()
  }

  // Explicit prebuilt dist/main/circuit.json target is not ignored as a generated output
  const prebuiltPath = path.join(fixture.tmpDir, "dist", "main", "circuit.json")
  const prebuiltWriter = new DevOutputWriter({
    componentFilePath: prebuiltPath,
  })
  expect(prebuiltWriter.isOutputPath(prebuiltPath)).toBe(false)
}, 30_000)
