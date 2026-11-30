import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, symlink, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { gzipSync } from "node:zlib"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("simulate plans PCB channels from raw and wrapped Circuit JSON", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuit = [
    {
      type: "simulation_pcb_transient_channel_simulation",
      simulation_pcb_transient_channel_simulation_id: "simulation_0",
      name: "DATA",
      bit_rate_bps: 20e6,
      allow_unrouted_traces: false,
    },
  ]
  const circuitJson = JSON.stringify(circuit)
  await writeFile(join(tmpDir, "board.json"), circuitJson)
  await writeFile(join(tmpDir, "board.json.gz"), gzipSync(circuitJson))
  await mkdir(join(tmpDir, "inputs"))
  await writeFile(
    join(tmpDir, "inputs", "run.json"),
    JSON.stringify({ circuit: "../board.json.gz" }),
  )

  for (const file of ["board.json", "board.json.gz", "inputs/run.json"]) {
    const result = await runCommand(`tsci simulate ${file} --output report`)
    expect(result.exitCode).not.toBe(0)
    expect(result.stderr).toContain("DATA: require distinct named signals")
    expect(existsSync(join(tmpDir, "report"))).toBe(false)
  }

  await mkdir(join(tmpDir, "report"))
  const result = await runCommand("tsci simulate board.json --output report")
  expect(result.exitCode).not.toBe(0)
  expect(result.stderr).toContain("Use a fresh output directory")

  await writeFile(
    join(tmpDir, "mixed.json"),
    JSON.stringify([
      ...circuit,
      { type: "simulation_experiment", spice_engine: "ngspice" },
    ]),
  )
  const mixed = await runCommand("tsci simulate mixed.json")
  expect(mixed.exitCode).not.toBe(0)
  expect(mixed.stderr).toContain(
    "Run PCB channel simulations and analog experiments in separate entries",
  )
}, 30_000)

test("simulate prompts legacy pcb_spice sources to migrate", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await symlink(resolve("node_modules"), join(tmpDir, "node_modules"), "dir")
  await writeFile(
    join(tmpDir, "legacy.circuit.tsx"),
    `import { analog } from "@tscircuit/core"
export default () => <board width={10} height={10} routingDisabled schematicDisabled>
  <analog.transientsimulation name="SI" spiceEngine="pcb_spice" duration="512ns" timePerStep="10ps" />
</board>`,
  )
  const result = await runCommand(
    "tsci simulate legacy.circuit.tsx --disable-parts-engine",
  )
  expect(result.exitCode).not.toBe(0)
  expect(result.stderr).toContain(
    'Replace spiceEngine="pcb_spice" with <simulation.pcbtransientchannelsimulation>',
  )
}, 30_000)
