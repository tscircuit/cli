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
  await server.start()
  const outputPath = getCircuitJsonBuildOutputPath(componentFilePath)
  return {
    server,
    projectDir,
    componentFilePath,
    outputPath,
    relativeEntryPath,
  }
}

test("writeOutputs writes the component at the exact build path after initial sync", async () => {
  const { server, projectDir, outputPath } = await getOutputFixture({
    writeOutputs: true,
    files: { "dist/old/circuit.json": "[]" },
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
  expect(file_list.some((file) => file.file_path.startsWith("dist/"))).toBe(
    false,
  )
}, 30_000)

test("filesystem edits rebuild outputs without syncing dist or causing a loop", async () => {
  const { server, componentFilePath, outputPath, projectDir } =
    await getOutputFixture({ writeOutputs: true })
  fs.writeFileSync(componentFilePath, circuitSource("4.7k"))
  await waitFor(() => resistanceAt(outputPath) === 4700)

  const modifiedAt = fs.statSync(outputPath).mtimeMs
  fs.writeFileSync(path.join(projectDir, "dist", "generated.json"), "[]")
  await pause(1000)
  expect(fs.statSync(outputPath).mtimeMs).toBe(modifiedAt)
  const { file_list } = await server.fsKy.get("api/files/list").json()
  expect(file_list.some((file) => file.file_path.startsWith("dist/"))).toBe(
    false,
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
