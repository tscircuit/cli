import type { Command } from "commander"
import kleur from "kleur"
import { type QuoteOptions, addQuoteOptions, getQuoteCommand } from "../shared"
import { estimateCircuithubQuoteForFile } from "./estimate-circuithub-quote"
import { estimateJlcpcbQuoteForFile } from "./estimate-jlcpcb-quote"

export const registerQuoteEstimate = (program: Command) => {
  addQuoteOptions(
    getQuoteCommand(program)
      .command("estimate")
      .description(
        "Estimate the cost of manufacturing a board, offline: at JLCPCB (fabrication, assembly, parts, shipping and taxes), or with --circuithub at CircuitHub (boards, parts and assembly for each offer, excluding shipping and tax)",
      ),
  )
    .option(
      "--circuithub",
      "Estimate CircuitHub's assembled-board prices instead (no account or network needed). Uses --quantity and --json; the JLCPCB options don't apply",
    )
    .action(
      async (
        file: string | undefined,
        options: QuoteOptions & { circuithub?: boolean },
      ) => {
        try {
          if (options.circuithub && options.refreshPrices) {
            throw new Error(
              "--refresh-prices is only available for JLCPCB estimates.",
            )
          }
          const quote = options.circuithub
            ? await estimateCircuithubQuoteForFile({ file, options })
            : await estimateJlcpcbQuoteForFile({ file, options })
          if (!quote) process.exitCode = 1
        } catch (error) {
          console.error(
            kleur.red(error instanceof Error ? error.message : String(error)),
          )
          process.exitCode = 1
        }
      },
    )
}
