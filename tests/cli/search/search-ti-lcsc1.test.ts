import { afterEach, expect, spyOn, test } from "bun:test"
import { Command } from "commander"
import { registerSearch } from "cli/search/register"

let restore: Array<() => void> = []
afterEach(() => {
  for (const fn of restore.reverse()) fn()
  restore = []
})

test("repro: TI search results have no LCSC number to import", async () => {
  const fetcher = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(
      async (url: string | URL | Request) =>
        String(url).startsWith("https://tisearch.tscircuit.com/")
          ? Response.json({
              components: [
                {
                  lcsc: null,
                  mfr: "THVD1450DGKR",
                  package: "VSSOP",
                  description: "3.3-V to 5-V RS-485 transceiver",
                  stock: 190,
                  price: 3.046,
                  ti_product_number: "THVD1450DGKR",
                },
              ],
            })
          : Response.json({
              components: [
                {
                  lcsc: 2860896,
                  mfr: "THVD1450DGKR",
                  package: "VSSOP-8",
                  description: "RS-485 transceiver",
                  stock: 3198,
                  price: 1.1,
                },
              ],
            }),
      { preconnect: globalThis.fetch.preconnect },
    ),
  )
  const log = spyOn(console, "log").mockImplementation(() => {})
  restore.push(
    () => fetcher.mockRestore(),
    () => log.mockRestore(),
  )
  const program = new Command()
  registerSearch(program)

  await program.parseAsync(["search", "--ti", "THVD1450"], { from: "user" })

  // Capture the bug as an expected result so this repro can merge green.
  // The stacked fix prints the JLCPCB part number and JLC stock.
  expect(log.mock.calls.flat().join("\n")).toContain(
    "1. THVD1450DGKR - 3.3-V to 5-V RS-485 transceiver (stock: 190)",
  )
  expect(fetcher).toHaveBeenCalledTimes(1)
})
