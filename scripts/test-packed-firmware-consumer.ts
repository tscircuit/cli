import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import JSZip from "jszip"
import {
  regulatorBoard,
  populatedOutputCapacitor,
} from "../tests/fixtures/firmware-automatic/regulator-board"
import datasheet from "../tests/fixtures/firmware-automatic/tps63001-datasheet.json"

interface ConsumerCommandOptions {
  cwd: string
  expectedExitCode?: number
  expectedText?: string
}

async function runConsumerCommand(
  command: string[],
  { cwd, expectedExitCode = 0, expectedText }: ConsumerCommandOptions,
) {
  const child = Bun.spawn(command, {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      ...process.env,
      TSCI_SKIP_SKILL_SETUP: "true",
      TSCIRCUIT_DATASHEET_API_BASE_URL: datasheetServer.url.toString(),
      TSCIRCUIT_CONFIG_DIR: join(cwd, ".config"),
    },
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  const output = stdout + stderr
  if (
    exitCode !== expectedExitCode ||
    (expectedText && !output.includes(expectedText))
  ) {
    throw new Error(
      `${command.join(" ")} exited ${exitCode}, expected ${expectedExitCode}\n${output}`,
    )
  }
}

const datasheetServer = Bun.serve({
  port: 0,
  fetch(request) {
    const url = new URL(request.url)
    return url.pathname === "/datasheets/get" &&
      url.searchParams.get("chip_name") === "tps63001drcr"
      ? Response.json(datasheet)
      : new Response(null, { status: 404 })
  },
})
const consumerDir = await mkdtemp(join(tmpdir(), "firmware-cli-consumer-"))
try {
  await runConsumerCommand(
    ["npm", "pack", "--ignore-scripts", "--pack-destination", consumerDir],
    { cwd: process.cwd() },
  )
  const archive = (await readdir(consumerDir)).find((name) =>
    name.endsWith(".tgz"),
  )
  if (!archive) throw new Error("CLI package archive was not created")
  // Keep transitive consumers on the same immutable preview stack.
  await writeFile(
    join(consumerDir, "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      overrides: Object.fromEntries(
        Object.entries(
          (await Bun.file("node_modules/tscircuit/package.json").json())
            .dependencies,
        ).filter(([, spec]) => String(spec).startsWith("https://pkg.pr.new/")),
      ),
      dependencies: { "@tscircuit/cli": `file:${join(consumerDir, archive)}` },
    }),
  )
  await runConsumerCommand([process.execPath, "install", "--ignore-scripts"], {
    cwd: consumerDir,
  })
  const cli = join(consumerDir, "node_modules/@tscircuit/cli/cli/entrypoint.js")
  const entry = join(consumerDir, "reference.circuit.tsx")
  await writeFile(entry, regulatorBoard.replace("OUTPUT_CAPACITOR", ""))
  await runConsumerCommand([process.execPath, cli, "check", entry], {
    cwd: consumerDir,
    expectedExitCode: 1,
    expectedText: "requires a populated capacitor",
  })
  await runConsumerCommand(
    [process.execPath, cli, "build", entry, "--disable-pcb"],
    {
      cwd: consumerDir,
      expectedExitCode: 1,
      expectedText: "source_firmware_compatibility_error",
    },
  )
  const gerbers = join(consumerDir, "reference-gerbers.zip")
  await runConsumerCommand(
    [
      process.execPath,
      cli,
      "export",
      entry,
      "--format",
      "gerbers",
      "--output",
      gerbers,
    ],
    {
      cwd: consumerDir,
      expectedExitCode: 1,
      expectedText: "Gerber export blocked",
    },
  )
  if (await Bun.file(gerbers).exists())
    throw new Error("Incompatible hardware produced a fabrication archive")
  await writeFile(
    entry,
    regulatorBoard.replace("OUTPUT_CAPACITOR", populatedOutputCapacitor),
  )
  await runConsumerCommand([process.execPath, cli, "check", entry], {
    cwd: consumerDir,
    expectedText: "Errors: 0",
  })
  await runConsumerCommand(
    [process.execPath, cli, "build", entry, "--disable-pcb"],
    { cwd: consumerDir },
  )
  await runConsumerCommand(
    [
      process.execPath,
      cli,
      "export",
      entry,
      "--format",
      "gerbers",
      "--output",
      gerbers,
    ],
    { cwd: consumerDir },
  )
  const zip = await JSZip.loadAsync(await Bun.file(gerbers).arrayBuffer())
  if (!zip.file("Edge_Cuts.gbr"))
    throw new Error("Corrected circuit did not produce a Gerber board outline")
  console.log(
    "Packed CLI: automatic datasheet requirements reject missing hardware in check/build/export; adding the capacitor passes all three",
  )
} finally {
  datasheetServer.stop(true)
  await rm(consumerDir, { recursive: true, force: true })
}
