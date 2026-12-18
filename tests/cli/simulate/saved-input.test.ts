import { expect, test } from "bun:test"
import { join } from "node:path"
import { gzipSync } from "node:zlib"
import { loadAnalogInput } from "cli/simulate/load-analog-input"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { getAnalogInput } from "./get-analog-input"

test("simulate reads saved circuits and resolves pipeline paths from the entry directory", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const json = JSON.stringify(await getAnalogInput())
  await Bun.write(join(tmpDir, "board.json"), json)
  await Bun.write(join(tmpDir, "board.json.gz"), gzipSync(json))
  const file = join(tmpDir, "nested", "pipeline.json")
  await Bun.write(file, JSON.stringify({ circuit: "../board.json.gz" }))
  const input = await loadAnalogInput({
    file,
    projectDir: tmpDir,
    platformConfig: {},
  })
  expect(input.baseDir).toBe(join(tmpDir, "nested"))
  for (const path of ["board.json", "board.json.gz", "nested/pipeline.json"]) {
    const result = await runCommand(`tsci simulate ${path} --workers 2`)
    expect(result.stderr).toContain(
      "--workers requires a PCB transient channel simulation",
    )
  }
  const result = await runCommand(
    "tsci simulate return-current board.json --frequency-hz 1000",
  )
  expect(result.stderr).toContain(
    "Select exactly one pcb_return_current experiment",
  )
}, 30000)
