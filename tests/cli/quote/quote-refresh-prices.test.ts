import { expect, test } from "bun:test"
import type { JlcpcbQuote } from "@tscircuit/circuit-json-to-jlcpcb-quote"
import path from "node:path"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("refresh-component-price refreshes one part from an empty project directory", async () => {
  const { tmpDir, registryDb, runCommand } = await getCliTestFixture({
    loggedIn: true,
    skipSkillSetup: true,
    env: { TSCIRCUIT_TOKEN: undefined },
    preload: path.resolve("tests/fixtures/quote-live-price-preload.ts"),
  })
  const token = registryDb.accounts[0].account_id
  await Bun.write(path.join(tmpDir, "fixture-session-token"), token)
  const command = "tsci quote refresh-component-price c2060769"
  const result = await runCommand(command)
  expect(result.exitCode).toBe(0)
  expect(result.stdout).toContain("C2060769")
  expect(result.stdout).toContain("30+ pcs   $4.2372 each")
  const json = await runCommand(`${command} --json`)
  expect(json.exitCode).toBe(0)
  expect(JSON.parse(json.stdout)).toMatchObject({
    lcsc: 2060769,
    price_source: "jlcpcb_website",
    price: "1-29:4.8621,30-:4.2372",
  })
  expect(
    result.stdout + result.stderr + json.stdout + json.stderr,
  ).not.toContain(token)
  const requests = (
    await Bun.file(path.join(tmpDir, "quote-requests.jsonl")).text()
  )
    .trim()
    .split("\n")
    .map((s) => JSON.parse(s))
  const refreshRequest = {
    path: "/components/list.json",
    lcsc: "C2060769",
    method: "POST",
    refresh: true,
    authenticated: true,
  }
  expect(requests).toEqual([refreshRequest, refreshRequest])
}, 60_000)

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
      <chip name="U2" footprint="sot23_6" manufacturerPartNumber="USBLC6-2SC6"
        supplierPartNumbers={{ lcsc: ["C7519"] }} />
    </board>
  )`,
  )
  const command =
    "tsci quote estimate board.circuit.tsx --quantity 30 --assembled 30 --json"
  const ordinary = await runCommand(command)
  expect(ordinary.exitCode).toBe(0)
  const bomParts = (stdout: string) => {
    const { bom }: JlcpcbQuote = JSON.parse(stdout)
    return Object.fromEntries(bom.map(({ part }) => [part.lcsc, part]))
  }
  expect(bomParts(ordinary.stdout).C2060769.unitPrice).toBe(0.7049)
  const live = await runCommand(`${command} --refresh-price c2060769`)
  expect(live.exitCode).toBe(0)
  expect(live.stdout + live.stderr).not.toContain(token)
  expect(bomParts(live.stdout).C2060769.priceTiers).toContainEqual({
    fromQuantity: 30,
    unitPrice: 4.2372,
  })
  expect(bomParts(live.stdout).C7519.unitPrice).toBe(0.12)
  const absent = await runCommand(`${command} --refresh-price C999`)
  expect(absent.exitCode).toBe(1)
  expect(absent.stderr).toContain("No BOM line matched C999")
  const lines = await Bun.file(path.join(tmpDir, "quote-requests.jsonl")).text()
  const requests = lines
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
  expect(requests.filter((r) => r.refresh || r.authenticated)).toEqual([
    {
      path: "/components/list.json",
      lcsc: "C2060769",
      method: "POST",
      refresh: true,
      authenticated: true,
    },
  ])
  expect(
    requests.filter((r) => r.lcsc === "C7519" && r.method === "GET"),
  ).toHaveLength(3)
}, 90_000)

test("a signed-out staff refresh explains how to sign in before loading a board", async () => {
  const { runCommand } = await getCliTestFixture({
    skipSkillSetup: true,
    env: { TSCIRCUIT_TOKEN: undefined },
  })
  const result = await runCommand(
    "tsci quote estimate missing.circuit.json --refresh-price C2060769",
  )
  expect(result.exitCode).toBe(1)
  expect(result.stderr).toContain("tsci auth login")
  const standalone = await runCommand(
    "tsci quote refresh-component-price C2060769",
  )
  expect(standalone.exitCode).toBe(1)
  expect(standalone.stderr).toContain("tsci auth login")
  const missingId = await runCommand("tsci quote estimate --refresh-price")
  expect(missingId.exitCode).toBe(1)
  expect(missingId.stderr).toContain("argument missing")
  const invalid = await runCommand(
    "tsci quote estimate --refresh-price INA240A1DR",
  )
  expect(invalid.exitCode).toBe(1)
  expect(invalid.stderr).toContain("Expected one LCSC part number")
}, 30_000)
