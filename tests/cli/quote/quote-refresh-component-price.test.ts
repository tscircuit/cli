import { expect, test } from "bun:test"
import type { JlcpcbQuote } from "@tscircuit/circuit-json-to-jlcpcb-quote"
import path from "node:path"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("the standalone command and board quote refresh just the selected part", async () => {
  const refreshes: { lcsc: string | null; authorization: string | null }[] = []
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const url = new URL(request.url)
      const lcsc = url.searchParams.get("search")
      const authorization = request.headers.get("authorization")
      if (request.method === "POST" || authorization) {
        refreshes.push({ lcsc, authorization })
      }
      if (url.pathname !== "/components/list.json") {
        return new Response(null, { status: 404 })
      }
      if (lcsc === "C2060769" || lcsc === "C1234") {
        const refreshed =
          request.method === "POST" &&
          url.searchParams.get("refresh_price") === "true"
        return Response.json({
          components: [
            {
              lcsc: Number(lcsc.slice(1)),
              mfr: "INA240A1DR",
              package: "SOIC-8",
              price: refreshed ? "1-29:4.8621,30-:4.2372" : "1-:0.7049",
              ...(refreshed && { price_source: "jlcpcb_website" }),
            },
          ],
        })
      }
      return Response.json({
        components: [
          {
            lcsc: 7519,
            mfr: "USBLC6-2SC6",
            package: "SOT-23-6",
            price: "1-:0.12",
          },
        ],
      })
    },
  })
  globalThis.deferredCleanupFns.push(async () => {
    await server.stop(true)
  })

  const { tmpDir, registryDb, runCommand } = await getCliTestFixture({
    loggedIn: true,
    skipSkillSetup: true,
    preload: path.resolve("tests/fixtures/fake-jlcsearch-preload.ts"),
    env: {
      TSCIRCUIT_TOKEN: undefined,
      TEST_JLCSEARCH_URL: server.url.href,
    },
  })
  const token = registryDb.accounts[0].account_id
  const refresh = { lcsc: "C2060769", authorization: `Bearer ${token}` }
  const direct = await runCommand("tsci quote refresh-component-price C2060769")
  expect(direct.exitCode).toBe(0)
  expect(direct.stdout).toContain("30+ pcs   $4.2372 each")
  expect(refreshes).toEqual([refresh])

  await Bun.write(
    path.join(tmpDir, "board.circuit.tsx"),
    `export default () => (
    <board width="20mm" height="20mm">
      <chip name="U1" footprint="soic8" supplierPartNumbers={{ lcsc: ["C2060769"] }} />
      <chip name="U2" footprint="sot23_6" supplierPartNumbers={{ lcsc: ["C7519"] }} />
    </board>
  )`,
  )
  const estimateCommand =
    "tsci quote estimate board.circuit.tsx --quantity 30 --assembled 30 --json --refresh-price"
  const estimate = await runCommand(`${estimateCommand} C2060769`)
  expect(estimate.exitCode).toBe(0)
  const { bom }: JlcpcbQuote = JSON.parse(estimate.stdout)
  const parts = Object.fromEntries(bom.map(({ part }) => [part.lcsc, part]))
  expect(parts.C2060769.priceTiers).toContainEqual({
    fromQuantity: 30,
    unitPrice: 4.2372,
  })
  expect(parts.C7519.unitPrice).toBe(0.12)
  expect(refreshes).toEqual([refresh, refresh])

  const estimateWithUnrelatedRefresh = await runCommand(
    `${estimateCommand} C1234`,
  )
  expect(estimateWithUnrelatedRefresh.exitCode).toBe(0)
  const unrelatedQuote: JlcpcbQuote = JSON.parse(
    estimateWithUnrelatedRefresh.stdout,
  )
  expect(unrelatedQuote.bom.map(({ part }) => part.lcsc).sort()).toEqual([
    "C2060769",
    "C7519",
  ])
  expect(refreshes).toEqual([refresh, refresh, { ...refresh, lcsc: "C1234" }])
}, 30_000)
