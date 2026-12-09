import { expect, test } from "bun:test"
import path from "node:path"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("board quotes use the saved staff session only for a requested live price refresh", async () => {
  const { tmpDir, registryDb, runCommand } = await getCliTestFixture({
    loggedIn: true,
    skipSkillSetup: true,
    env: { TSCIRCUIT_TOKEN: undefined },
    preload: path.resolve("tests/fixtures/quote-live-price-preload.ts"),
  })
  const token = registryDb.accounts[0].account_id
  await Bun.write(path.join(tmpDir, "fixture-session-token"), token)
  await Bun.write(
    path.join(tmpDir, "board.circuit.tsx"),
    `export default () => (
    <board width="20mm" height="20mm">
      <chip name="U1" footprint="soic8" manufacturerPartNumber="INA240A1DR"
        supplierPartNumbers={{ lcsc: ["C2060769"] }} />
    </board>
  )`,
  )
  const command =
    "tsci quote estimate board.circuit.tsx --quantity 30 --assembled 30 --json"
  const ordinary = await runCommand(command)
  expect(ordinary.exitCode).toBe(0)
  expect(JSON.parse(ordinary.stdout).bom[0].part.unitPrice).toBe(0.7049)
  const live = await runCommand(`${command} --refresh-prices`)
  expect(live.exitCode).toBe(0)
  expect(live.stdout + live.stderr).not.toContain(token)
  expect(JSON.parse(live.stdout).bom[0].part.priceTiers).toContainEqual({
    fromQuantity: 30,
    unitPrice: 4.2372,
  })
  const lines = await Bun.file(path.join(tmpDir, "quote-requests.jsonl")).text()
  const requests = lines
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
  expect(requests.filter((r) => r.path === "/components/list.json")).toEqual([
    {
      path: "/components/list.json",
      method: "GET",
      refresh: false,
      authenticated: false,
    },
    {
      path: "/components/list.json",
      method: "POST",
      refresh: true,
      authenticated: true,
    },
  ])
  expect(requests.filter((r) => r.authenticated)).toHaveLength(1)
}, 90_000)

test("a signed-out staff refresh explains how to sign in before loading a board", async () => {
  const { runCommand } = await getCliTestFixture({
    skipSkillSetup: true,
    env: { TSCIRCUIT_TOKEN: undefined },
  })
  const result = await runCommand(
    "tsci quote estimate missing.circuit.json --refresh-prices",
  )
  expect(result.exitCode).toBe(1)
  expect(result.stderr).toContain("tsci auth login")
}, 30_000)
