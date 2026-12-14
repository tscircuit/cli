import { expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import { Command } from "commander"
import { DevServer } from "cli/dev/DevServer"
import { registerDev } from "cli/dev/register"
import getPort from "get-port"
import {
  DevOutputWriter,
  resolveDevCircuitJsonOutputPath,
} from "lib/dev/dev-output-writer"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("tsci dev registers --write-outputs option and resolves build-compatible output paths", () => {
  const program = new Command()
  registerDev(program)
  const devCommand = program.commands.find((cmd) => cmd.name() === "dev")
  expect(devCommand).toBeDefined()
  expect(
    devCommand?.options.some((opt) => opt.long === "--write-outputs"),
  ).toBe(true)

  expect(
    resolveDevCircuitJsonOutputPath("/proj", "/proj/index.tsx").replaceAll(
      "\\",
      "/",
    ),
  ).toEndWith("/proj/dist/index/circuit.json")
  expect(
    resolveDevCircuitJsonOutputPath(
      "/proj",
      "/proj/boards/controller.board.tsx",
    ).replaceAll("\\", "/"),
  ).toEndWith("/proj/dist/boards/controller/circuit.json")
  expect(
    resolveDevCircuitJsonOutputPath(
      "/proj",
      "/proj/my-board.circuit.tsx",
    ).replaceAll("\\", "/"),
  ).toEndWith("/proj/dist/my-board/circuit.json")
})

test("DevOutputWriter coalesces rapid rebuilds and preserves last valid circuit.json on failure", async () => {
  const fixture = await getCliTestFixture()
  const entryPath = path.join(fixture.tmpDir, "index.tsx")
  fs.writeFileSync(entryPath, "export default () => <board />")

  let buildCount = 0
  let shouldFail = false
  const writer = new DevOutputWriter({
    projectDir: fixture.tmpDir,
    componentFilePath: entryPath,
    debounceMs: 20,
    buildRunner: async ({ outputPath, filePath }) => {
      buildCount += 1
      const currentRun = buildCount
      await new Promise((resolve) => setTimeout(resolve, 40))
      if (shouldFail) {
        return {
          filePath,
          outputPath,
          ok: false,
          errors: ["Simulated syntax error"],
          warnings: [],
          isFatalError: {
            errorType: "circuit_generation_failed",
            message: "Simulated syntax error",
          },
        }
      }
      fs.writeFileSync(
        outputPath,
        JSON.stringify([{ type: "source_board", run: currentRun }], null, 2),
      )
      return {
        filePath,
        outputPath,
        ok: true,
        errors: [],
        warnings: [],
      }
    },
  })

  try {
    writer.scheduleBuild({ immediate: true })
    await new Promise((resolve) => setTimeout(resolve, 10))
    // Burst of saves while the first build is still in flight should coalesce to one follow-up build
    writer.scheduleBuild()
    writer.scheduleBuild()
    writer.scheduleBuild()
    await writer.waitForIdle()

    expect(buildCount).toBe(2)
    expect(fs.existsSync(writer.outputPath)).toBe(true)
    const afterCoalesced = JSON.parse(
      fs.readFileSync(writer.outputPath, "utf-8"),
    )
    expect(afterCoalesced).toEqual([{ type: "source_board", run: 2 }])

    // Failing rebuild must preserve the last valid circuit.json
    shouldFail = true
    writer.scheduleBuild({ immediate: true })
    await writer.waitForIdle()

    expect(buildCount).toBe(3)
    const afterFailure = JSON.parse(fs.readFileSync(writer.outputPath, "utf-8"))
    expect(afterFailure).toEqual([{ type: "source_board", run: 2 }])
  } finally {
    await writer.stop()
  }
})

test("DevServer with writeOutputs writes and updates dist/<board>/circuit.json without syncing dist/", async () => {
  const fixture = await getCliTestFixture()
  const devServerPort = await getPort()
  const entryPath = path.join(fixture.tmpDir, "index.tsx")

  await Bun.write(
    entryPath,
    `
export default () => (
  <board width="10mm" height="10mm">
    <resistor name="R1" resistance="1k" footprint="0402" />
  </board>
)
`,
  )
  await Bun.write(
    path.join(fixture.tmpDir, "package.json"),
    JSON.stringify({ name: "dev-write-outputs-test", version: "0.0.1" }),
  )
  const linkType = process.platform === "win32" ? "junction" : "dir"
  fs.mkdirSync(path.join(fixture.tmpDir, "node_modules"), { recursive: true })
  fs.symlinkSync(
    path.dirname(require.resolve("react/package.json")),
    path.join(fixture.tmpDir, "node_modules", "react"),
    linkType,
  )
  fs.symlinkSync(
    path.dirname(require.resolve("tscircuit/package.json")),
    path.join(fixture.tmpDir, "node_modules", "tscircuit"),
    linkType,
  )

  const devServer = new DevServer({
    port: devServerPort,
    componentFilePath: entryPath,
    projectDir: fixture.tmpDir,
    writeOutputs: true,
  })

  try {
    await devServer.start()
    await devServer.outputWriter!.waitForIdle()

    const outputPath = path.join(
      fixture.tmpDir,
      "dist",
      "index",
      "circuit.json",
    )
    expect(fs.existsSync(outputPath)).toBe(true)

    const initialCircuitJson = JSON.parse(
      fs.readFileSync(outputPath, "utf-8"),
    ) as Array<{ type?: string; name?: string; resistance?: number }>
    const initialResistor = initialCircuitJson.find(
      (el) => el.type === "source_component" && el.name === "R1",
    )
    expect(initialResistor?.resistance).toBe(1000)

    // Update the board and trigger filesystem sync directly to avoid OS watcher timing flakiness
    await Bun.write(
      entryPath,
      `
export default () => (
  <board width="10mm" height="10mm">
    <resistor name="R1" resistance="10k" footprint="0402" />
    <capacitor name="C1" capacitance="100nF" footprint="0402" />
  </board>
)
`,
    )
    await devServer.handleFileChangedOnFilesystem(entryPath)
    await devServer.outputWriter!.waitForIdle()

    const updatedCircuitJson = JSON.parse(
      fs.readFileSync(outputPath, "utf-8"),
    ) as Array<{ type?: string; name?: string; resistance?: number }>
    expect(
      updatedCircuitJson.find(
        (el) => el.type === "source_component" && el.name === "R1",
      )?.resistance,
    ).toBe(10000)
    expect(
      updatedCircuitJson.some(
        (el) => el.type === "source_component" && el.name === "C1",
      ),
    ).toBe(true)

    // Verify dist/ outputs were NOT uploaded to the dev file server
    const fileListRes = await fetch(
      `http://localhost:${devServerPort}/api/files/list`,
    )
    const { file_list } = (await fileListRes.json()) as {
      file_list: Array<{ file_path: string }>
    }
    expect(
      file_list.some((f) =>
        f.file_path.replaceAll("\\", "/").startsWith("dist/"),
      ),
    ).toBe(false)
  } finally {
    await devServer.stop()
  }
}, 60_000)
