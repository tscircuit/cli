import { expect, spyOn, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { AnyCircuitElement } from "circuit-json"
import getPort from "get-port"
import { DevServer } from "lib/dev/DevServer"
import { DevOutputWriter } from "lib/dev/dev-output-writer"
import { getCircuitJsonBuildOutputPath } from "lib/shared/circuit-json-build-cache"

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const circuitSource = (resistance: string) => `export default () => (
  <board width="10mm" height="10mm">
    <resistor name="R1" resistance="${resistance}" footprint="0402" />
  </board>
)`

const waitFor = async (condition: () => boolean | Promise<boolean>) => {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (await condition()) return
    await pause(50)
  }
  throw new Error("Timed out waiting for dev output update")
}

const withTimeout = async <T>(promise: Promise<T>) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Dev worker did not finish")),
          5000,
        )
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

const prebuiltCircuitSource = (resistance: number) =>
  JSON.stringify([
    {
      type: "source_component",
      ftype: "simple_resistor",
      source_component_id: "source_component_0",
      name: "R1",
      resistance,
    },
  ])

const readCircuit = (outputPath: string): AnyCircuitElement[] =>
  JSON.parse(fs.readFileSync(outputPath, "utf-8"))

const resistanceAt = (outputPath: string) =>
  readCircuit(outputPath).find(
    (element) =>
      element.type === "source_component" &&
      element.ftype === "simple_resistor",
  )?.resistance

const getOutputFixture = async (
  options: {
    writeOutputs?: boolean
    relativeEntryPath?: string
    source?: string
    files?: Record<string, string>
    start?: boolean
  } = {},
) => {
  const port = await getPort()
  const projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "tsci-dev-outputs-"))
  const relativeEntryPath = options.relativeEntryPath ?? "boards/main.board.tsx"
  const componentFilePath = path.join(projectDir, relativeEntryPath)
  fs.mkdirSync(path.join(projectDir, "node_modules"))
  for (const dependency of ["react", "tscircuit"]) {
    fs.symlinkSync(
      path.resolve("node_modules", dependency),
      path.join(projectDir, "node_modules", dependency),
      "dir",
    )
  }
  for (const [relativePath, content] of Object.entries({
    "package.json": "{}",
    [relativeEntryPath]: options.source ?? circuitSource("1k"),
    ...options.files,
  })) {
    const filePath = path.join(projectDir, relativePath)
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, content)
  }
  const server = new DevServer({
    port,
    componentFilePath,
    projectDir,
    ...(options.writeOutputs === undefined
      ? {}
      : { writeOutputs: options.writeOutputs }),
  })
  globalThis.deferredCleanupFns.push(async () => {
    await server.stop()
    fs.rmSync(projectDir, { recursive: true, force: true })
  })
  if (options.start !== false) await server.start()
  const outputPath = getCircuitJsonBuildOutputPath(componentFilePath)
  return {
    server,
    projectDir,
    componentFilePath,
    outputPath,
    relativeEntryPath,
  }
}

const startDevCommand = ({
  cwd,
  file,
  port,
  writeOutputs = false,
}: {
  cwd: string
  file: string
  port: number
  writeOutputs?: boolean
}) => {
  const command = Bun.spawn(
    [
      process.execPath,
      path.resolve("cli/main.ts"),
      "dev",
      file,
      "--port",
      String(port),
      ...(writeOutputs ? ["--write-outputs"] : []),
    ],
    {
      cwd,
      env: {
        ...process.env,
        TSCIRCUIT_CONFIG_DIR: path.join(cwd, ".cli-config"),
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  )
  const output = Promise.all([
    new Response(command.stdout).text(),
    new Response(command.stderr).text(),
  ])
  globalThis.deferredCleanupFns.unshift(async () => {
    command.kill()
    await command.exited
    await output
  })
  return command
}

test("dev dist/main/circuit.json keeps its selected input synced without --write-outputs", async () => {
  const {
    server,
    projectDir,
    componentFilePath,
    relativeEntryPath,
    outputPath,
  } = await getOutputFixture({
    start: false,
    relativeEntryPath: "dist/main/circuit.json",
    source: prebuiltCircuitSource(1000),
  })
  const command = startDevCommand({
    cwd: projectDir,
    file: relativeEntryPath,
    port: server.port,
  })
  const fileContent = async () => {
    try {
      return (
        await server.fsKy
          .get("api/files/get", {
            searchParams: { file_path: relativeEntryPath },
          })
          .json()
      ).file.text_content
    } catch {
      return undefined
    }
  }
  await waitFor(
    async () => (await fileContent()) === prebuiltCircuitSource(1000),
  )
  fs.writeFileSync(componentFilePath, prebuiltCircuitSource(4700))
  await waitFor(
    async () => (await fileContent()) === prebuiltCircuitSource(4700),
  )
  expect(command.exitCode).toBeNull()
  expect(fs.existsSync(outputPath)).toBe(false)
}, 30_000)

test("writeOutputs preserves an explicitly selected dist input and excludes its generated output", async () => {
  const {
    server,
    componentFilePath,
    relativeEntryPath,
    outputPath,
    projectDir,
  } = await getOutputFixture({
    writeOutputs: true,
    relativeEntryPath: "dist/main/circuit.json",
    source: prebuiltCircuitSource(1000),
  })
  expect(resistanceAt(outputPath)).toBe(1000)
  fs.writeFileSync(componentFilePath, prebuiltCircuitSource(4700))
  await waitFor(() => resistanceAt(outputPath) === 4700)
  await waitFor(
    async () =>
      (
        await server.fsKy
          .get("api/files/get", {
            searchParams: { file_path: relativeEntryPath },
          })
          .json()
      ).file.text_content === prebuiltCircuitSource(4700),
  )
  const { file_list } = await server.fsKy.get("api/files/list").json()
  expect(file_list.map((file) => file.file_path)).not.toContain(
    path.relative(projectDir, outputPath),
  )
}, 30_000)

test("dev launched from package/src writes at the normal build root", async () => {
  const { server, projectDir, componentFilePath } = await getOutputFixture({
    start: false,
    relativeEntryPath: "src/main.board.tsx",
    files: {
      "tscircuit.config.ts":
        "export default { platformConfig: { pcbDisabled: true } }",
    },
  })
  const watchDir = path.join(projectDir, "src")
  startDevCommand({
    cwd: watchDir,
    file: "main.board.tsx",
    port: server.port,
    writeOutputs: true,
  })
  const expectedOutputPath = path.join(
    projectDir,
    "dist",
    "src",
    "main",
    "circuit.json",
  )
  await waitFor(() => fs.existsSync(expectedOutputPath))
  expect(resistanceAt(expectedOutputPath)).toBe(1000)
  expect(
    readCircuit(expectedOutputPath).some(
      (element) => element.type === "pcb_component",
    ),
  ).toBe(false)
  expect(fs.existsSync(path.join(watchDir, "dist"))).toBe(false)
  fs.writeFileSync(componentFilePath, circuitSource("4.7k"))
  await waitFor(() => resistanceAt(expectedOutputPath) === 4700)
  expect(fs.existsSync(path.join(watchDir, "dist"))).toBe(false)
}, 30_000)

test("workers with an unclosed setInterval publish outputs, rebuild and stop", async () => {
  // Release a leaked interval during cleanup if a regression causes a timeout.
  const intervalSource = `import fs from "node:fs"
import path from "node:path"
const interval = setInterval(() => {
  fs.writeFileSync(path.join(import.meta.dir, ".worker-heartbeat"), String(Date.now()))
  if (fs.existsSync(path.join(import.meta.dir, ".release-worker"))) {
    clearInterval(interval)
  }
}, 20)
`
  const { server, componentFilePath, outputPath } = await getOutputFixture({
    start: false,
    writeOutputs: true,
    source: `${intervalSource}export const circuitJson = ${prebuiltCircuitSource(1000)}`,
  })
  const starting = server.start()
  try {
    await withTimeout(starting)
    expect(resistanceAt(outputPath)).toBe(1000)
    fs.writeFileSync(
      componentFilePath,
      `${intervalSource}export const circuitJson = ${prebuiltCircuitSource(4700)}`,
    )
    await waitFor(() => resistanceAt(outputPath) === 4700)
    const heartbeatPath = path.join(
      path.dirname(componentFilePath),
      ".worker-heartbeat",
    )
    const heartbeat = () =>
      fs.existsSync(heartbeatPath)
        ? fs.readFileSync(heartbeatPath, "utf-8")
        : undefined
    const lastHeartbeat = heartbeat()
    await withTimeout(server.stop())
    await pause(150)
    expect(heartbeat()).toBe(lastHeartbeat)
    expect(fs.readdirSync(path.dirname(outputPath))).toEqual(["circuit.json"])
  } finally {
    fs.writeFileSync(
      path.join(path.dirname(componentFilePath), ".release-worker"),
      "",
    )
    await starting
    await server.stop()
  }
}, 30_000)

test("manual-edits.json disk edits rebuild placements without uploads or browser echoes", async () => {
  const manualEdits = (x: number) =>
    JSON.stringify({
      pcb_placements: [{ selector: ".R1", center: { x, y: 0 } }],
    })
  const { server, projectDir, outputPath } = await getOutputFixture({
    writeOutputs: true,
    source: `import manualEdits from "./manual-edits.json"
${circuitSource("1k").replace("<board ", "<board manualEdits={manualEdits} ")}`,
    files: { "boards/manual-edits.json": manualEdits(0) },
  })
  const placementX = () =>
    readCircuit(outputPath).find((element) => element.type === "pcb_component")
      ?.center.x
  expect(placementX()).toBe(0)
  await server.fsKy.post("api/events/reset", { json: {} })
  fs.writeFileSync(
    path.join(projectDir, "boards", "manual-edits.json"),
    manualEdits(2),
  )
  await waitFor(() => placementX() === 2)
  const filePath = "boards/manual-edits.json"
  const file = await server.fsKy
    .get("api/files/get", { searchParams: { file_path: filePath } })
    .json()
  expect(file.file.text_content).toBe(manualEdits(0))
  const updates = async () =>
    (await server.fsKy.get("api/events/list").json()).event_list.filter(
      (event) =>
        event.event_type === "FILE_UPDATED" && event.file_path === filePath,
    )
  expect(await updates()).toHaveLength(0)
  await server.fsKy.post("api/files/upsert", {
    json: { file_path: filePath, text_content: manualEdits(3) },
  })
  await waitFor(() => placementX() === 3)
  const modifiedAt = fs.statSync(outputPath).mtimeMs
  await pause(1000)
  expect(fs.statSync(outputPath).mtimeMs).toBe(modifiedAt)
  expect(await updates()).toHaveLength(1)
}, 30_000)

test("writeOutputs writes the component at the exact build path after initial sync", async () => {
  const { server, projectDir, outputPath } = await getOutputFixture({
    writeOutputs: true,
    files: {
      "dist/old/circuit.json": "[]",
      "dist/boards/main/circuit.json": prebuiltCircuitSource(2200),
    },
  })
  expect(outputPath).toBe(
    path.join(projectDir, "dist", "boards", "main", "circuit.json"),
  )
  expect(readCircuit(outputPath)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: "source_component",
        name: "R1",
        resistance: 1000,
      }),
    ]),
  )
  const { file_list } = await server.fsKy.get("api/files/list").json()
  const filePaths = file_list.map((file) => file.file_path)
  expect(filePaths).toContain("dist/old/circuit.json")
  expect(filePaths).not.toContain(path.relative(projectDir, outputPath))
}, 30_000)

test("filesystem edits rebuild outputs without syncing dist or causing a loop", async () => {
  const { server, componentFilePath, outputPath, projectDir } =
    await getOutputFixture({ writeOutputs: true })
  fs.writeFileSync(componentFilePath, circuitSource("4.7k"))
  await waitFor(() => resistanceAt(outputPath) === 4700)

  const stagingDir = path.join(path.dirname(outputPath), ".tsci-dev-test")
  fs.mkdirSync(stagingDir)
  fs.writeFileSync(path.join(stagingDir, "circuit.json"), "[]")
  fs.writeFileSync(outputPath, fs.readFileSync(outputPath))
  const modifiedAt = fs.statSync(outputPath).mtimeMs
  await pause(1000)
  expect(fs.statSync(outputPath).mtimeMs).toBe(modifiedAt)
  const { file_list } = await server.fsKy.get("api/files/list").json()
  expect(file_list.map((file) => file.file_path)).not.toContain(
    path.relative(projectDir, outputPath),
  )
  const { event_list } = await server.fsKy.get("api/events/list").json()
  expect(
    event_list.some(
      (event) =>
        typeof event.file_path === "string" &&
        event.file_path.startsWith("dist/"),
    ),
  ).toBe(false)
}, 30_000)

test("invalid syntax and evaluation failures preserve the last output and recover", async () => {
  const { server, componentFilePath, outputPath } = await getOutputFixture({
    writeOutputs: true,
  })
  const errors = spyOn(console, "error").mockImplementation(() => {})
  try {
    for (const invalidSource of [
      "export default () => <board>",
      'export default () => { throw new Error("broken component") }',
    ]) {
      const previous = fs.readFileSync(outputPath, "utf-8")
      errors.mockClear()
      fs.writeFileSync(componentFilePath, invalidSource)
      await waitFor(() =>
        errors.mock.calls.some(([message]) =>
          String(message).includes("Failed to write build outputs"),
        ),
      )
      expect(fs.readFileSync(outputPath, "utf-8")).toBe(previous)
      expect(
        (await server.fsKy.get("api/files/list").json()).file_list.length,
      ).toBeGreaterThan(0)

      const resistance = resistanceAt(outputPath) === 1000 ? "4.7k" : "1k"
      fs.writeFileSync(componentFilePath, circuitSource(resistance))
      await waitFor(
        () => resistanceAt(outputPath) === (resistance === "1k" ? 1000 : 4700),
      )
    }
  } finally {
    await server.stop()
    errors.mockRestore()
  }
}, 30_000)

test("dev leaves outputs disabled by default, including after a source change", async () => {
  const { server, projectDir, componentFilePath, relativeEntryPath } =
    await getOutputFixture()
  expect(fs.existsSync(path.join(projectDir, "dist"))).toBe(false)
  const source = circuitSource("4.7k")
  fs.writeFileSync(componentFilePath, source)
  await waitFor(async () => {
    const { file } = await server.fsKy
      .get("api/files/get", { searchParams: { file_path: relativeEntryPath } })
      .json()
    return file.text_content === source
  })
  await pause(300)
  expect(fs.existsSync(path.join(projectDir, "dist"))).toBe(false)
}, 30_000)

test("server-originated edits rebuild outputs even when filesystem echoes are suppressed", async () => {
  const { server, outputPath, relativeEntryPath, componentFilePath } =
    await getOutputFixture({ writeOutputs: true })
  await server.fsKy.post("api/events/reset", { json: {} })
  const source = circuitSource("4.7k")
  await server.fsKy.post("api/files/upsert", {
    json: { file_path: relativeEntryPath, text_content: source },
  })
  await waitFor(() => resistanceAt(outputPath) === 4700)
  expect(fs.readFileSync(componentFilePath, "utf-8")).toBe(source)
  await pause(600)
  const { event_list } = await server.fsKy.get("api/events/list").json()
  expect(
    event_list.filter(
      (event) =>
        event.event_type === "FILE_UPDATED" &&
        event.file_path === relativeEntryPath,
    ),
  ).toHaveLength(1)
}, 30_000)

test("edits to imported dependencies reload their modules", async () => {
  const { projectDir, outputPath } = await getOutputFixture({
    writeOutputs: true,
    source: `import { resistance } from "./value"
${circuitSource("PLACEHOLDER").replace('"PLACEHOLDER"', "{resistance}")}`,
    files: { "boards/value.ts": 'export const resistance = "1k"' },
  })
  expect(resistanceAt(outputPath)).toBe(1000)
  fs.writeFileSync(
    path.join(projectDir, "boards", "value.ts"),
    'export const resistance = "4.7k"',
  )
  await waitFor(() => resistanceAt(outputPath) === 4700)
}, 30_000)

test("file additions, renames and deletions trigger output builds", async () => {
  const { projectDir, outputPath } = await getOutputFixture({
    writeOutputs: true,
    source: `import fs from "node:fs"
const files = fs.readdirSync(import.meta.dir)
const resistance = files.includes("part.json") ? "4.7k" : files.includes("renamed.json") ? "10k" : "1k"
${circuitSource("PLACEHOLDER").replace('"PLACEHOLDER"', "{resistance}")}`,
  })
  const originalPath = path.join(projectDir, "boards", "part.json")
  const renamedPath = path.join(projectDir, "boards", "renamed.json")
  fs.writeFileSync(originalPath, "{}")
  await waitFor(() => resistanceAt(outputPath) === 4700)
  fs.renameSync(originalPath, renamedPath)
  await waitFor(() => resistanceAt(outputPath) === 10_000)
  fs.unlinkSync(renamedPath)
  await waitFor(() => resistanceAt(outputPath) === 1000)
}, 30_000)

for (const [relativeEntryPath, relativeOutputPath] of [
  ["main.circuit.json", "dist/main/circuit.json"],
  ["circuit.json", "dist/circuit.json"],
  ["boards/circuit.json", "dist/boards/circuit.json"],
]) {
  test(`prebuilt ${relativeEntryPath} uses the build path without overwriting its input`, async () => {
    const source = JSON.stringify([
      {
        type: "source_component",
        ftype: "simple_resistor",
        name: "R1",
        resistance: 1000,
      },
    ])
    const { componentFilePath, projectDir, outputPath } =
      await getOutputFixture({
        writeOutputs: true,
        relativeEntryPath,
        source,
      })
    expect(outputPath).toBe(path.join(projectDir, relativeOutputPath))
    expect(fs.readFileSync(componentFilePath, "utf-8")).toBe(source)
    expect(readCircuit(outputPath)).toEqual(JSON.parse(source))
  }, 30_000)
}

test("output builds serialize changes into exactly one trailing rebuild", async () => {
  const writer = new DevOutputWriter({
    componentFilePath: "/unused/main.tsx",
    projectDir: "/unused",
  })
  let release!: () => void
  const build = spyOn(
    writer as unknown as { writeOutputs: () => Promise<void> },
    "writeOutputs",
  )
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    .mockResolvedValue(undefined)
  const started = writer.start()
  writer.requestBuild()
  writer.requestBuild()
  writer.requestBuild()
  expect(build).toHaveBeenCalledTimes(1)
  release()
  await started
  expect(build).toHaveBeenCalledTimes(2)
  await writer.stop()
  build.mockRestore()
})

test("stop drops pending output builds and waits for the in-flight build", async () => {
  const writer = new DevOutputWriter({
    componentFilePath: "/unused/main.tsx",
    projectDir: "/unused",
  })
  let release!: () => void
  const build = spyOn(
    writer as unknown as { writeOutputs: () => Promise<void> },
    "writeOutputs",
  ).mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        release = resolve
      }),
  )
  const started = writer.start()
  writer.requestBuild()
  let stopped = false
  const stopping = writer.stop().then(() => {
    stopped = true
  })
  await pause(150)
  expect(stopped).toBe(false)
  release()
  await started
  await stopping
  writer.requestBuild()
  await pause(150)
  expect(build).toHaveBeenCalledTimes(1)
  build.mockRestore()
})

test("stop cancels a scheduled output build before it starts", async () => {
  const writer = new DevOutputWriter({
    componentFilePath: "/unused/main.tsx",
    projectDir: "/unused",
  })
  const build = spyOn(
    writer as unknown as { writeOutputs: () => Promise<void> },
    "writeOutputs",
  ).mockResolvedValue(undefined)
  await writer.start()
  writer.requestBuild()
  await writer.stop()
  await pause(150)
  expect(build).toHaveBeenCalledTimes(1)
  build.mockRestore()
})

test("DevServer.stop waits for its worker and prevents writes after cleanup", async () => {
  const gateSource = `import fs from "node:fs"
import path from "node:path"
const gatePath = path.join(import.meta.dir, ".build-gate")
if (fs.existsSync(gatePath)) {
  fs.writeFileSync(path.join(import.meta.dir, ".build-started"), "")
  while (fs.existsSync(gatePath)) {
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
}
`
  const { server, componentFilePath, outputPath, projectDir } =
    await getOutputFixture({
      writeOutputs: true,
      source: gateSource + circuitSource("1k"),
    })
  const gatePath = path.join(path.dirname(componentFilePath), ".build-gate")
  const startedPath = path.join(
    path.dirname(componentFilePath),
    ".build-started",
  )
  try {
    const previousOutput = fs.readFileSync(outputPath, "utf-8")
    fs.writeFileSync(gatePath, "")
    fs.writeFileSync(componentFilePath, gateSource + circuitSource("4.7k"))
    await waitFor(() => fs.existsSync(startedPath))
    let stopped = false
    const stopping = server.stop().then(() => {
      stopped = true
    })
    await pause(150)
    expect(stopped).toBe(false)
    fs.unlinkSync(gatePath)
    await stopping
    expect(fs.readFileSync(outputPath, "utf-8")).toBe(previousOutput)
    expect(fs.readdirSync(path.dirname(outputPath))).toEqual(["circuit.json"])
    fs.rmSync(projectDir, { recursive: true, force: true })
    await pause(350)
    expect(fs.existsSync(projectDir)).toBe(false)
  } finally {
    fs.rmSync(gatePath, { force: true })
    await server.stop()
  }
}, 30_000)

test("tsci dev --help advertises --write-outputs", async () => {
  const command = Bun.spawn(
    [process.execPath, path.resolve("cli/main.ts"), "dev", "--help"],
    { stdout: "pipe", stderr: "pipe" },
  )
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(command.stdout).text(),
    new Response(command.stderr).text(),
    command.exited,
  ])
  expect(exitCode).toBe(0)
  expect(stderr).toBe("")
  expect(stdout).toContain("--write-outputs")
  expect(stdout).toContain("Write build outputs")
}, 30_000)
