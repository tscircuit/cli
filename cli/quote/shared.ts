import type { JlcpcbQuoteOptions } from "@tscircuit/circuit-json-to-jlcpcb-quote"
import { type Command, InvalidArgumentError } from "commander"
import kleur from "kleur"

export type PcbaType = "auto" | "economic" | "standard"
export type SurfaceFinish = "hasl_lead_free" | "hasl_leaded" | "enig"
export type ShippingCarrier = "dhl" | "ups"

export interface QuoteOptions {
  assembly: boolean
  quantity: number
  assembled?: number
  panelDesigns?: number
  pcbPanelFee?: number
  pcbBaseCost?: number
  pcba: PcbaType
  finish: SurfaceFinish
  carrier: ShippingCarrier
  shippingCost?: number
  weight?: number
  json?: boolean
}

export const getJlcpcbOrderOptions = (
  options: QuoteOptions,
): JlcpcbQuoteOptions => ({
  quantity: options.quantity,
  panelDesigns: options.panelDesigns,
  pcbPanelFee: options.pcbPanelFee,
  pcbBaseCost: options.pcbBaseCost,
  assembledQuantity: options.assembly ? options.assembled : undefined,
  assembly: options.assembly ? options.pcba : "none",
  surfaceFinish: options.finish,
  carrier: options.carrier,
  shippingCost: options.shippingCost,
  shippingWeightKg: options.weight,
  unresolvedParts: "exclude",
})

const parsePositiveInteger = (label: string) => (text: string) => {
  const count = Number(text)
  if (!Number.isInteger(count) || count < 1) {
    throw new InvalidArgumentError(`${label} must be a positive integer.`)
  }
  return count
}

const parseNonNegativeNumber = (label: string) => (text: string) => {
  const amount = Number(text)
  if (!text.trim() || !Number.isFinite(amount) || amount < 0) {
    throw new InvalidArgumentError(`${label} must be a number of at least 0.`)
  }
  return amount
}

const parseChoice =
  <Choice extends string>(label: string, choices: Choice[]) =>
  (text: string): Choice => {
    const choice = choices.find((candidate) => candidate === text)
    if (!choice) {
      throw new InvalidArgumentError(
        `${label} must be one of: ${choices.join(", ")}.`,
      )
    }
    return choice
  }

export const getQuoteCommand = (program: Command) =>
  program.commands.find((command) => command.name() === "quote")!

export const addQuoteOptions = (command: Command) =>
  command
    .argument("[file]", "Path to the source file or circuit JSON to quote")
    .option("--assembly", "Include PCB assembly in the quote", true)
    .option("--no-assembly", "Quote the bare PCB without assembly")
    .option(
      "--quantity <count>",
      "Number of PCBs to quote",
      parsePositiveInteger("Quantity"),
      5,
    )
    .option(
      "--assembled <count>",
      "JLCPCB: number of PCBs to assemble, at most --quantity (default: 2, or --quantity if lower)",
      parsePositiveInteger("Assembled boards"),
    )
    .option(
      "--panel-designs <count>",
      "JLCPCB: distinct designs per panel, counting repeated designs once (default: 1)",
      parsePositiveInteger("Panel design count"),
    )
    .option(
      "--pcb-base-cost <usd>",
      "JLCPCB: quoted engineering plus board cost for the entire rigid PCB order, before surcharges",
      parseNonNegativeNumber("PCB base cost"),
    )
    .option(
      "--pcb-panel-fee <usd>",
      "JLCPCB: quoted PCB panel fee for the whole order, excluding assembly. Requires at least 2 designs. Enter 0 for a confirmed waiver",
      parseNonNegativeNumber("PCB panel fee"),
    )
    .option(
      "--pcba <type>",
      "JLCPCB: assembly service, auto (Economic when the board allows it), economic or standard",
      parseChoice<PcbaType>("PCBA type", ["auto", "economic", "standard"]),
      "auto",
    )
    .option(
      "--finish <finish>",
      "JLCPCB: surface finish, hasl_lead_free, hasl_leaded or enig",
      parseChoice<SurfaceFinish>("Surface finish", [
        "hasl_lead_free",
        "hasl_leaded",
        "enig",
      ]),
      "hasl_lead_free",
    )
    .option(
      "--carrier <carrier>",
      "JLCPCB: shipping carrier for the grand total, dhl or ups",
      parseChoice<ShippingCarrier>("Carrier", ["dhl", "ups"]),
      "dhl",
    )
    .option(
      "--shipping-cost <usd>",
      "JLCPCB: exact shipping cost from JLCPCB's checkout (estimated if omitted)",
      parseNonNegativeNumber("Shipping cost"),
    )
    .option(
      "--weight <kg>",
      "JLCPCB: order weight from JLCPCB's quote page (estimated if omitted)",
      parseNonNegativeNumber("Weight"),
    )
    .option("--json", "Output the quote as JSON")

/** `--quantity 5` or `--quantity 1,5,25`. */
export const parseQuoteQuantities = (text: string) => {
  const quantities = text.split(",").map((part) => Number(part.trim()))
  if (
    quantities.length === 0 ||
    quantities.some((count) => !Number.isInteger(count) || count < 1)
  ) {
    throw new InvalidArgumentError(
      "Quantity must be a positive integer or a comma-separated list of them.",
    )
  }
  return quantities
}

export const parseCamTimeoutMinutes = (text: string) => {
  const minutes = Number(text)
  if (!Number.isFinite(minutes) || minutes < 0) {
    throw new InvalidArgumentError("CAM timeout must be a number of minutes.")
  }
  return minutes
}

/** Print a CircuitHub command's error and set a failing exit code. */
export const reportCircuithubError = (error: unknown) => {
  // A sign-in CircuitHub has ended is already removed by the time it says so
  // (see getCircuithubAccessToken), so there is nothing to clean up here.
  console.error(
    kleur.red(error instanceof Error ? error.message : String(error)),
  )
  process.exitCode = 1
}
