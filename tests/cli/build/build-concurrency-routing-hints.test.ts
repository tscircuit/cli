import { expect, test } from "bun:test"
import { mkdir, symlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const blocked = `export default () => (
  <board width={14} height={10} layers={1}>
    <testpoint name="TP1" pcbX={-5} />
    <testpoint name="TP2" pcbX={5} />
    <keepout shape="rect" width={2} height={10} pcbX={0} pcbY={0} />
    <trace name="CLK" from="TP1.pin1" to="TP2.pin1" />
  </board>
)`

const cross = `export default () => (
  <board width="14mm" height="10mm">
    <testpoint name="TP1" pcbX={-5} pcbY={0} />
    <testpoint name="TP2" pcbX={5} pcbY={0} />
    <testpoint name="TP3" pcbX={0} pcbY={-3} />
    <testpoint name="TP4" pcbX={0} pcbY={3} />
    <trace name="CLK" from="TP1.pin1" to="TP2.pin1" pcbPath={[{ x: 1, y: 0 }]} />
    <trace name="DATA" from="TP3.pin1" to="TP4.pin1" pcbPath={[{ x: 0, y: 1 }]} />
  </board>
)`

const missing = `export default () => (
  <board width={14} height={10} routeRemaining={false}>
    <testpoint name="TP1" pcbX={-5} pcbY={2} />
    <testpoint name="TP2" pcbX={5} pcbY={2} />
    <testpoint name="TP3" pcbX={-5} pcbY={-2} />
    <testpoint name="TP4" pcbX={5} pcbY={-2} />
    <trace name="CLK" from="TP1.pin1" to="TP2.pin1" />
    <trace name="DATA" from="TP3.pin1" to="TP4.pin1" />
  </board>
)`

const skipped = `export default () => (
  <board width={14} height={10}>
    <testpoint name="TP1" pcbX={-5} />
    <testpoint name="TP2" pcbX={15} />
    <trace name="CLK" from="TP1.pin1" to="TP2.pin1" />
  </board>
)`

test("parallel builds suggest smaller phases only for multiple missing traces", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await mkdir(path.join(tmpDir, "node_modules"))
  await symlink(
    path.resolve("node_modules/react"),
    path.join(tmpDir, "node_modules/react"),
    "dir",
  )
  for (const [name, board] of Object.entries({
    blocked,
    cross,
    missing,
    skipped,
  })) {
    await writeFile(path.join(tmpDir, `${name}.circuit.tsx`), board)
  }

  const { exitCode, stdout } = await runCommand(
    "tsci build --concurrency 2 --disable-parts-engine",
  )
  expect(exitCode).toBe(1)
  expect(stdout).toContain("Autorouting was skipped")
  const hints = stdout
    .split("\n")
    .filter((line) => line.startsWith("Routing hint:"))
  expect(hints.sort()).toMatchInlineSnapshot(`
    [
      "Routing hint: Adjust pcbPath for a manual trace. For an autorouted trace, use a later <autoroutingphase reroute /> with connection or region.",
      "Routing hint: Check routeRemaining or route the missing traces in smaller groups with <autoroutingphase />.",
      "Routing hint: Rerun with --autorouter-dump-srj failed to save the failed phase's input and error.",
    ]
  `)
}, 60_000)
