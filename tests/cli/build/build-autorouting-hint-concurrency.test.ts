import { expect, test } from "bun:test"
import { mkdir, symlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const board = `
export default () => (
  <board width={14} height={10} layers={1}>
    <testpoint name="TP1" pcbX={-5} />
    <testpoint name="TP2" pcbX={5} />
    <keepout shape="rect" width={2} height={10} pcbX={0} pcbY={0} />
    <trace from="TP1.pin1" to="TP2.pin1" />
  </board>
)`

test("each failed board in a parallel build gets a hint", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await mkdir(path.join(tmpDir, "node_modules"))
  await symlink(
    path.resolve("node_modules/react"),
    path.join(tmpDir, "node_modules/react"),
    "dir",
  )
  await writeFile(path.join(tmpDir, "first.circuit.tsx"), board)
  await writeFile(path.join(tmpDir, "second.circuit.tsx"), board)

  const { exitCode, stdout } = await runCommand(
    "tsci build --concurrency 2 --disable-parts-engine",
  )
  expect(exitCode).toBe(1)
  expect(stdout.match(/Routing hint: .*/g)).toEqual([
    "Routing hint: Rerun with --autorouter-debug to save images of the board before routing and after each phase.",
    "Routing hint: Rerun with --autorouter-debug to save images of the board before routing and after each phase.",
  ])
}, 30_000)
