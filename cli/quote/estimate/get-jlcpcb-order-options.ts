import type { QuoteOptions } from "../shared"

export const getJlcpcbOrderOptions = (options: QuoteOptions) => ({
  quantity: options.quantity,
  panelDesigns: options.panelDesigns,
  pcbPanelFee: options.pcbPanelFee,
  pcbBaseCost: options.pcbBaseCost,
  assembledQuantity: options.assembly ? options.assembled : undefined,
  assembly: options.assembly ? options.pcba : ("none" as const),
  surfaceFinish: options.finish,
  carrier: options.carrier,
  shippingCost: options.shippingCost,
  shippingWeightKg: options.weight,
  unresolvedParts: "exclude" as const,
})
