import { expect, test } from "bun:test"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test(
  "tsci quote estimate --help describes both the JLCPCB and the CircuitHub estimate",
  async () => {
    const { runCommand } = await getCliTestFixture()
    const { stdout, exitCode } = await runCommand("tsci quote estimate --help")
    expect(exitCode).toBe(0)
    const help = stdout.trim()
    // The command's description, before the arguments.
    expect(
      help.slice(0, help.indexOf("Arguments:")).trim(),
    ).toMatchInlineSnapshot(`
        "Usage: tsci quote estimate [options] [file]

        Estimate the cost of manufacturing a board, offline: at JLCPCB (fabrication,
        assembly, parts, shipping and taxes), or with --circuithub at CircuitHub
        (boards, parts and assembly for each offer, excluding shipping and tax)"
      `)
    // The CircuitHub flag says what it uses, and the JLCPCB-only options say so.
    const flag = help.slice(help.indexOf("\n  --circuithub"))
    expect(
      flag.slice(0, flag.indexOf("-h, --help")).trim(),
    ).toMatchInlineSnapshot(`
      "--circuithub                  Estimate CircuitHub's assembled-board prices
                                      instead (no account or network needed). Uses
                                      --quantity and --json; the JLCPCB options don't
                                      apply"
    `)
    for (const option of [
      "--assembled",
      "--pcba",
      "--finish",
      "--carrier",
      "--shipping-cost",
      "--weight",
      "--taxes-and-fees-cost",
      "--import-tax-rate",
      "--sales-tax-rate",
    ]) {
      const line = help.split("\n").find((l) => l.trim().startsWith(option))
      expect({ option, line }).toMatchObject({
        option,
        line: expect.stringContaining("JLCPCB:"),
      })
    }
  },
  { timeout: 60_000 },
)
