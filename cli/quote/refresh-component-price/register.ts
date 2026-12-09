import type { Command } from "commander"
import kleur from "kleur"
import {
  getPriceRefreshToken,
  refreshJlcpcbPartPrice,
} from "../refresh-jlcpcb-part-price"
import { getQuoteCommand, parseLcscNumber } from "../shared"

export const registerQuoteComponentRefreshPrice = (program: Command) => {
  getQuoteCommand(program)
    .command("refresh-component-price")
    .description(
      "Refresh JLCPCB price tiers for one LCSC part using your staff session",
    )
    .argument("<lcsc>", "LCSC part number, e.g. C2060769", parseLcscNumber)
    .option("--json", "Output the refreshed part as JSON")
    .action(async (lcsc: string, options: { json?: boolean }) => {
      try {
        const part = await refreshJlcpcbPartPrice(lcsc, getPriceRefreshToken())
        if (options.json) {
          console.log(JSON.stringify(part, null, 2))
          return
        }
        console.log(`${lcsc} — JLCPCB unit prices (USD)`)
        for (const tier of part.price.split(",")) {
          const [quantity, unitPrice] = tier.split(":")
          console.log(
            `  ${quantity.replace(/-$/, "+")} pcs   $${unitPrice} each`,
          )
        }
      } catch (error) {
        console.error(
          kleur.red(error instanceof Error ? error.message : String(error)),
        )
        process.exitCode = 1
      }
    })
}
