import { expect, test } from "bun:test"
import { readFile, readdir, rm, symlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("build generates physical stackup SVGs from TSX in serial and worker modes", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await symlink(
    path.resolve("node_modules"),
    path.join(tmpDir, "node_modules"),
    "dir",
  )
  const source = path.join(tmpDir, "board.circuit.tsx")
  await writeFile(
    source,
    `export default () => <board width={20} height={12} layers={2} thickness={1.6} fabricatorPreset="jlcpcb_standard" />`,
  )
  let boardId = ""
  for (const concurrency of [1, 2]) {
    await rm(path.join(tmpDir, "dist"), { recursive: true, force: true })
    const flags = concurrency === 1 ? "--stackups" : `--stackup ${boardId}.svg`
    const result = await runCommand(
      `tsci build ${source} ${flags} --concurrency ${concurrency} --disable-parts-engine`,
    )
    expect(result.exitCode, result.stderr).toBe(0)
    const outputDir = path.join(tmpDir, "dist/board")
    const circuitJson = JSON.parse(
      await readFile(path.join(outputDir, "circuit.json"), "utf8"),
    )
    const stackup = circuitJson.find(
      (element: any) => element.type === "pcb_stackup",
    )
    expect(stackup).toBeDefined()
    boardId = stackup.pcb_board_id
    expect(await readdir(path.join(outputDir, "stackups"))).toEqual([
      `${boardId}.svg`,
    ])
    const svg = await readFile(
      path.join(outputDir, "stackups", `${boardId}.svg`),
      "utf8",
    )
    expect(svg).toContain(`data-pcb-board-id="${boardId}"`)
    expect(svg).toContain('data-stackup-inferred="false"')
    expect(svg).not.toMatch(/NaN|Infinity/)
  }
}, 90_000)
