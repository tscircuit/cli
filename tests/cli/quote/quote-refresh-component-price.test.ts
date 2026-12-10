import { expect, test } from "bun:test"
import path from "node:path"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("refresh-component-price requests one part using the saved staff session", async () => {
  const requests: Request[] = []
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      requests.push(request)
      return Response.json({
        components: [
          {
            lcsc: 2060769,
            price: "1-29:4.8621,30-:4.2372",
            price_source: "jlcpcb_website",
          },
        ],
      })
    },
  })
  globalThis.deferredCleanupFns.push(async () => {
    await server.stop(true)
  })

  const { registryDb, runCommand } = await getCliTestFixture({
    loggedIn: true,
    skipSkillSetup: true,
    preload: path.resolve("tests/fixtures/fake-jlcsearch-preload.ts"),
    env: {
      TSCIRCUIT_TOKEN: undefined,
      TEST_JLCSEARCH_URL: server.url.href,
    },
  })
  const command = "tsci quote refresh-component-price C2060769"
  const result = await runCommand(command)
  expect(result.exitCode).toBe(0)
  expect(result.stdout).toContain("30+ pcs   $4.2372 each")

  const multiple = await runCommand(`${command} C7519`)
  expect(multiple.exitCode).toBe(1)
  expect(multiple.stderr).toContain("too many arguments")
  expect(requests).toHaveLength(1)
  const [request] = requests
  const url = new URL(request.url)
  expect(request.method).toBe("POST")
  expect(url.pathname).toBe("/components/list.json")
  expect(url.searchParams.get("search")).toBe("C2060769")
  expect(url.searchParams.get("refresh_price")).toBe("true")
  expect(request.headers.get("authorization")).toBe(
    `Bearer ${registryDb.accounts[0].account_id}`,
  )
}, 30_000)
