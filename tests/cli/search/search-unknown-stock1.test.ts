import { afterEach, expect, spyOn, test } from "bun:test"
import { Command } from "commander"
import { registerSearch } from "cli/search/register"

let restore: Array<() => void> = []
afterEach(() => {
  for (const fn of restore.reverse()) fn()
  restore = []
})

test("repro: tsci search crashes on a JLC part with unknown stock", async () => {
  const fetcher = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(
      async () =>
        Response.json({
          components: [
            {
              lcsc: 80200,
              mfr: "BQ25895RTWR",
              package: "QFN-24-EP(4x4)",
              description: "Charging IC",
              stock: null,
              price: 1.5,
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

  // Capture the bug as an expected result so this repro can merge green.
  // The stacked fix prints "stock: unknown" instead.
  await expect(
    program.parseAsync(["search", "--jlcpcb", "C80200"], { from: "user" }),
  ).rejects.toThrow(TypeError)
})
