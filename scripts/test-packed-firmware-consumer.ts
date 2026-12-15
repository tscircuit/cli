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
  expectedText?: string
}

async function runConsumerCommand(
  command: string[],
  { cwd, expectedText }: ConsumerCommandOptions,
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
  if (exitCode !== 0 || (expectedText && !output.includes(expectedText))) {
    throw new Error(
      `${command.join(" ")} exited ${exitCode}, expected 0\n${output}`,
    )
  }
  return output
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
      overrides: (await Bun.file("package.json").json()).overrides,
      dependencies: {
        "@tscircuit/cli": `file:${join(consumerDir, archive)}`,
        tscircuit: (await Bun.file("package.json").json()).devDependencies
          .tscircuit,
      },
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
    expectedText: "should have a populated decoupling capacitor",
  })
  await runConsumerCommand(
    [process.execPath, cli, "build", entry, "--disable-pcb"],
    {
      cwd: consumerDir,
      expectedText: "should have a populated decoupling capacitor",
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
    },
  )
  const warningZip = await JSZip.loadAsync(
    await Bun.file(gerbers).arrayBuffer(),
  )
  if (!warningZip.file("Edge_Cuts.gbr"))
    throw new Error(
      "Warning-only circuit did not produce a Gerber board outline",
    )
  await rm(gerbers)
  await writeFile(
    entry,
    regulatorBoard.replace("OUTPUT_CAPACITOR", populatedOutputCapacitor),
  )
  const fixedOutput = await runConsumerCommand(
    [process.execPath, cli, "check", entry],
    {
      cwd: consumerDir,
      expectedText: "Errors: 0",
    },
  )
  if (fixedOutput.includes("source_firmware_compatibility_warning"))
    throw new Error("The fixed circuit retained a compatibility warning")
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
  await writeFile(
    entry,
    regulatorBoard.replace(
      "OUTPUT_CAPACITOR",
      populatedOutputCapacitor.replace(
        'name="C_OUT"',
        'name="C_OUT" doNotPlace',
      ),
    ),
  )
  await runConsumerCommand([process.execPath, cli, "check", "netlist", entry], {
    cwd: consumerDir,
    expectedText: "should have a populated decoupling capacitor",
  })
  console.log(
    "Packed CLI: missing hardware produces warnings in check/build; both Gerber exports succeed; adding the capacitor clears the compatibility warning",
  )
} finally {
  datasheetServer.stop(true)
  await rm(consumerDir, { recursive: true, force: true })
}
