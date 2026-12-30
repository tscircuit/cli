import { type Command, InvalidArgumentError } from "commander"
import kleur from "kleur"
import { refreshJlcpcbPartPrice } from "../refresh-jlcpcb-part-price"
import { getQuoteCommand } from "../shared"

const parseLcscNumber = (text: string) => {
  const lcsc = text.trim().toUpperCase()
  if (
    !/^C[1-9]\d*$/.test(lcsc) ||
    !Number.isSafeInteger(Number(lcsc.slice(1)))
  ) {
    throw new InvalidArgumentError(
      "Expected one LCSC part number, e.g. C2060769.",
    )
  }
  return lcsc
}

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
        const part = await refreshJlcpcbPartPrice(lcsc)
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
