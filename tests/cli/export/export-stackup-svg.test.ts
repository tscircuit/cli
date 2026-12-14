import "bun-match-svg"
import { expect, test } from "bun:test"
import { copyFile, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import fixture from "../../fixtures/stackups/multiple-boards.circuit.json"

test("export selects stackups by board ID or filename and honors --output", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuit = path.join(tmpDir, "boards.circuit.json")
  await copyFile(
    path.join(
      import.meta.dir,
      "../../fixtures/stackups/multiple-boards.circuit.json",
    ),
    circuit,
  )
  const selected = await runCommand(
    `tsci export ${circuit} --format stackup-svg --stackup main`,
  )
  expect(selected.exitCode, selected.stderr).toBe(0)
  const svg = await readFile(path.join(tmpDir, "main.svg"), "utf8")
  expect(svg).toContain('data-pcb-board-id="main"')
  expect(svg).toContain("MAIN-FR4")
  expect(svg).toContain("main_via")
  expect(svg).not.toContain("sensor_via")
  expect(svg).not.toMatch(/NaN|Infinity/)
  await expect(svg).toMatchSvgSnapshot(import.meta.path)

  const output = path.join(tmpDir, "inspection.svg")
  const filename = await runCommand(
    `tsci export ${circuit} --stackup sensor.svg --output ${output}`,
  )
  expect(filename.exitCode, filename.stderr).toBe(0)
  expect(await readFile(output, "utf8")).toContain('data-pcb-board-id="sensor"')

  const ambiguous = await runCommand(
    `tsci export ${circuit} --format stackup-svg`,
  )
  expect(ambiguous.exitCode).toBe(1)
  expect(ambiguous.stderr).toContain("--stackup")
  const missing = await runCommand(`tsci export ${circuit} --stackup missing`)
  expect(missing.exitCode).toBe(1)
  expect(missing.stderr).toContain("not found")
  const incompatible = await runCommand(
    `tsci export ${circuit} --format json --stackup main`,
  )
  expect(incompatible.exitCode).toBe(1)
  expect(incompatible.stderr).toContain(
    "--stackup requires --format stackup-svg",
  )
}, 60_000)

test("export defaults to the only physical stackup and rejects missing construction", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const circuit = path.join(tmpDir, "board.circuit.json")
  await writeFile(circuit, JSON.stringify(fixture.slice(0, 3)))
  const single = await runCommand(`tsci export ${circuit} --format stackup-svg`)
  expect(single.exitCode, single.stderr).toBe(0)
  expect(await readFile(path.join(tmpDir, "main.svg"), "utf8")).toContain(
    'data-pcb-board-id="main"',
  )
  await writeFile(circuit, JSON.stringify([fixture[6]]))
  const missing = await runCommand(
    `tsci export ${circuit} --format stackup-svg`,
  )
  expect(missing.exitCode).toBe(1)
  expect(missing.stderr).toContain("No physical PCB stackups")
  expect(
    await Bun.file(path.join(tmpDir, "without-stackup.svg")).exists(),
  ).toBe(false)
}, 30_000)
