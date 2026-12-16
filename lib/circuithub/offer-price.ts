/** Prefer an explicitly present new field, including null, over its deprecated alias. */
export function offerPrice(price: {
  subtotal?: string | null
  manufacturingTotal?: string | null
  unitPrice?: string | null
  manufacturingUnitPrice?: string | null
  lineItemsTotal?: string | null
  manufacturingSubtotal?: string | null
}) {
  const decimal = (value: unknown): value is string =>
    typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value)
  const total = "subtotal" in price ? price.subtotal : price.manufacturingTotal
  if (!decimal(total))
    throw new Error("CircuitHub returned an invalid offer subtotal.")
  const unitPrice =
    "unitPrice" in price ? price.unitPrice : price.manufacturingUnitPrice
  const lineItemsTotal =
    "lineItemsTotal" in price
      ? price.lineItemsTotal
      : price.manufacturingSubtotal
  for (const value of [unitPrice, lineItemsTotal]) {
    if (value != null && !decimal(value))
      throw new Error("CircuitHub returned an invalid offer price.")
  }
  return {
    total,
    unitPrice: unitPrice ?? null,
    lineItemsTotal: lineItemsTotal ?? null,
  }
}
