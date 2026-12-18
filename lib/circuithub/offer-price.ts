const isDecimalAmount = (amount: unknown): amount is string =>
  typeof amount === "string" && /^\d+(?:\.\d+)?$/.test(amount)

/** Prefer an explicitly present new field, including null, over its deprecated alias. */
export function offerPrice(price: {
  subtotal?: string | null
  manufacturingTotal?: string | null
  unitPrice?: string | null
  manufacturingUnitPrice?: string | null
  lineItemsTotal?: string | null
  manufacturingSubtotal?: string | null
}) {
  const total = "subtotal" in price ? price.subtotal : price.manufacturingTotal
  if (!isDecimalAmount(total))
    throw new Error("CircuitHub returned an invalid offer subtotal.")
  const unitPrice =
    "unitPrice" in price ? price.unitPrice : price.manufacturingUnitPrice
  const lineItemsTotal =
    "lineItemsTotal" in price
      ? price.lineItemsTotal
      : price.manufacturingSubtotal
  for (const amount of [unitPrice, lineItemsTotal]) {
    if (amount != null && !isDecimalAmount(amount))
      throw new Error("CircuitHub returned an invalid offer price.")
  }
  return {
    total,
    unitPrice: unitPrice ?? null,
    lineItemsTotal: lineItemsTotal ?? null,
  }
}
