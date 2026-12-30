import { expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import { Command } from "commander"
import { DevServer } from "cli/dev/DevServer"
import { registerDev } from "cli/dev/register"
import getPort from "get-port"
import {
  DevOutputWriter,
  resolveDevBuildProjectDir,
  resolveDevCircuitJsonOutputPath,
} from "lib/dev/dev-output-writer"
import { BUILD_HISTORY_DIR_NAME } from "lib/shared/circuit-json-build-history"
import { getOrGenerateCircuitJson } from "lib/shared/get-or-generate-circuit-json"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("tsci dev registers --write-outputs and resolves build-compatible output paths across subdirectories", async () => {
  const program = new Command()
  registerDev(program)
  const devCommand = program.commands.find((cmd) => cmd.name() === "dev")
  expect(devCommand).toBeDefined()
  expect(
    devCommand?.options.some((opt) => opt.long === "--write-outputs"),
  ).toBe(true)

  const fixture = await getCliTestFixture()
  fs.writeFileSync(
    path.join(fixture.tmpDir, "package.json"),
    JSON.stringify({ name: "sub-pkg", version: "0.0.1" }),
  )
  const srcDir = path.join(fixture.tmpDir, "src")
  fs.mkdirSync(srcDir, { recursive: true })
  const entryInSrc = path.join(srcDir, "main.board.tsx")
  fs.writeFileSync(entryInSrc, "export default () => null")

  // Even when projectDir is `<pkg>/src` (e.g. `tsci dev main.board.tsx` invoked inside `src/`),
  // build output resolves to `<pkg>/dist/src/main/circuit.json` matching `tsci build`.
  expect(resolveDevBuildProjectDir(srcDir, entryInSrc)).toBe(
    path.resolve(fixture.tmpDir),
  )
  expect(
    resolveDevCircuitJsonOutputPath(srcDir, entryInSrc).replaceAll("\\", "/"),
  ).toEndWith("/dist/src/main/circuit.json")
})

test("DevOutputWriter coalesces bursts, preserves last valid output on failure, and archives preexisting output once", async () => {
  const fixture = await getCliTestFixture()
  const entryPath = path.join(fixture.tmpDir, "index.tsx")
  await Bun.write(entryPath, "export default () => null")
  await Bun.write(path.join(fixture.tmpDir, "package.json"), "{}")

  const expectedOutputPath = path.join(
    fixture.tmpDir,
    "dist",
    "index",
    "circuit.json",
  )
  fs.mkdirSync(path.dirname(expectedOutputPath), { recursive: true })
  fs.writeFileSync(
    expectedOutputPath,
    JSON.stringify([{ type: "source_board", run: 0 }], null, 2),
  )

  let buildCount = 0
  let shouldFail = false

  const writer = new DevOutputWriter({
    projectDir: fixture.tmpDir,
    componentFilePath: entryPath,
    debounceMs: 25,
    buildRunner: async ({ filePath, outputPath }) => {
      const currentRun = ++buildCount
      if (currentRun === 1) {
        await new Promise((resolve) => setTimeout(resolve, 60))
      }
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
    // Burst of edits during an in-flight build should coalesce into one trailing build
    writer.scheduleBuild()
    writer.scheduleBuild()
    writer.scheduleBuild()
    await writer.waitForIdle()

    expect(buildCount).toBe(2)
    expect(JSON.parse(fs.readFileSync(writer.outputPath, "utf-8"))).toEqual([
      { type: "source_board", run: 2 },
    ])

    // Preexisting build was archived once; subsequent live saves do not bloat history
    const historyDir = path.join(fixture.tmpDir, BUILD_HISTORY_DIR_NAME)
    expect(fs.existsSync(historyDir)).toBe(true)
    expect(fs.readdirSync(historyDir)).toHaveLength(1)

    // Failing rebuild must keep the previous valid circuit.json and leave no temp dirs
    shouldFail = true
    writer.scheduleBuild({ immediate: true })
    await writer.waitForIdle()

    expect(buildCount).toBe(3)
    expect(JSON.parse(fs.readFileSync(writer.outputPath, "utf-8"))).toEqual([
      { type: "source_board", run: 2 },
    ])
    expect(
      fs
        .readdirSync(path.dirname(writer.outputPath))
        .some((name) => name.startsWith(".dev-output-")),
    ).toBe(false)
  } finally {
    await writer.stop()
  }
})

test("DevServer with writeOutputs builds on startup, updates on imported/manual-edits changes, and satisfies build cache", async () => {
  const fixture = await getCliTestFixture()
  const devServerPort = await getPort()
  const entryPath = path.join(fixture.tmpDir, "index.tsx")
  const partPath = path.join(fixture.tmpDir, "part.tsx")
  const manualEditsPath = path.join(fixture.tmpDir, "manual-edits.json")

  await Bun.write(partPath, "export const RESISTANCE = '1k'\n")
  await Bun.write(
    manualEditsPath,
    JSON.stringify({
      pcb_placements: [
        {
          selector: "R1",
          center: { x: 1, y: 2 },
          relative_to: "group_center",
        },
      ],
    }),
  )
  await Bun.write(
    entryPath,
    `
import { RESISTANCE } from "./part"
import manualEdits from "./manual-edits.json"

export default () => (
  <board width="10mm" height="10mm" manualEdits={manualEdits}>
    <resistor name="R1" resistance={RESISTANCE} footprint="0402" />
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
    ) as Array<{
      type?: string
      name?: string
      resistance?: number
      center?: { x: number; y: number }
    }>
    expect(
      initialCircuitJson.find(
        (el) => el.type === "source_component" && el.name === "R1",
      )?.resistance,
    ).toBe(1000)
    expect(
      initialCircuitJson.find((el) => el.type === "pcb_component")?.center,
    ).toEqual({ x: 1, y: 2 })

    // Verify `getOrGenerateCircuitJson` (used by `tsci export`) gets an immediate cache hit
    const cachedResult = await getOrGenerateCircuitJson({
      filePath: entryPath,
      projectDir: fixture.tmpDir,
    })
    expect(cachedResult.cacheHit).toBe(true)

    // Edit an imported module (`./part.tsx`) and verify fresh worker reloads ESM graph
    await Bun.write(partPath, "export const RESISTANCE = '10k'\n")
    await devServer.handleFileChangedOnFilesystem(partPath)
    await devServer.outputWriter!.waitForIdle()

    const afterPartUpdate = JSON.parse(
      fs.readFileSync(outputPath, "utf-8"),
    ) as Array<{ type?: string; name?: string; resistance?: number }>
    expect(
      afterPartUpdate.find(
        (el) => el.type === "source_component" && el.name === "R1",
      )?.resistance,
    ).toBe(10000)

    // Edit `manual-edits.json` and verify output rebuilds even though browser sync skips uploading it
    await Bun.write(
      manualEditsPath,
      JSON.stringify({
        pcb_placements: [
          {
            selector: "R1",
            center: { x: 3, y: -1 },
            relative_to: "group_center",
          },
        ],
      }),
    )
    await devServer.handleFileChangedOnFilesystem(manualEditsPath)
    await devServer.outputWriter!.waitForIdle()

    const afterManualEdit = JSON.parse(
      fs.readFileSync(outputPath, "utf-8"),
    ) as Array<{ type?: string; center?: { x: number; y: number } }>
    expect(
      afterManualEdit.find((el) => el.type === "pcb_component")?.center,
    ).toEqual({ x: 3, y: -1 })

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

test("DevServer does not write dist outputs when writeOutputs is disabled", async () => {
  const fixture = await getCliTestFixture()
  const devServerPort = await getPort()
  const entryPath = path.join(fixture.tmpDir, "index.tsx")
  await Bun.write(
    entryPath,
    "export default () => <board width='10mm' height='10mm' />",
  )
  await Bun.write(path.join(fixture.tmpDir, "package.json"), "{}")

  const devServer = new DevServer({
    port: devServerPort,
    componentFilePath: entryPath,
    projectDir: fixture.tmpDir,
  })

  try {
    await devServer.start()
    expect(devServer.outputWriter).toBeUndefined()
    expect(fs.existsSync(path.join(fixture.tmpDir, "dist"))).toBe(false)
  } finally {
    await devServer.stop()
  }
})

test("DevServer preserves explicitly selected prebuilt dist circuit.json entry", async () => {
  const fixture = await getCliTestFixture()
  const devServerPort = await getPort()
  const prebuiltPath = path.join(fixture.tmpDir, "dist", "main", "circuit.json")
  fs.mkdirSync(path.dirname(prebuiltPath), { recursive: true })
  const prebuiltJson = JSON.stringify([
    { type: "source_board", id: "prebuilt" },
  ])
  fs.writeFileSync(prebuiltPath, prebuiltJson)
  fs.writeFileSync(path.join(fixture.tmpDir, "package.json"), "{}")

  const devServer = new DevServer({
    port: devServerPort,
    componentFilePath: prebuiltPath,
    projectDir: fixture.tmpDir,
    writeOutputs: true,
  })

  try {
    await devServer.start()
    await devServer.outputWriter!.waitForIdle()

    expect(fs.readFileSync(prebuiltPath, "utf-8")).toBe(prebuiltJson)
    expect(fs.existsSync(path.join(fixture.tmpDir, "dist", "dist"))).toBe(false)
    const fileListRes = await fetch(
      `http://localhost:${devServerPort}/api/files/list`,
    )
    const { file_list } = (await fileListRes.json()) as {
      file_list: Array<{ file_path: string }>
    }
    expect(
      file_list.some(
        (f) => f.file_path.replaceAll("\\", "/") === "dist/main/circuit.json",
      ),
    ).toBe(true)
  } finally {
    await devServer.stop()
  }
})
