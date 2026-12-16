import { expect, test } from "bun:test"
import { offerPrice } from "../../lib/circuithub/offer-price"
import { formatCircuithubQuoteResult } from "../../lib/circuithub/format-circuithub-quote"
import { createCircuithubApi } from "../../lib/circuithub/circuithub-api"

const old = {
  manufacturingTotal: "774.450",
  manufacturingSubtotal: "1180.00",
  manufacturingUnitPrice: "77.45",
}
const current = {
  subtotal: "774.450",
  lineItemsTotal: "1180.00",
  unitPrice: "77.45",
}
for (const price of [old, current, { ...old, ...current }]) {
  test(`reads overlap pricing ${JSON.stringify(price)}`, () => {
    expect(offerPrice(price)).toEqual({
      total: "774.450",
      unitPrice: "77.45",
      lineItemsTotal: "1180.00",
    })
  })
}
test("new zero and null fields override old aliases", () => {
  expect(
    offerPrice({
      ...old,
      subtotal: "0",
      unitPrice: null,
      lineItemsTotal: null,
    }),
  ).toEqual({ total: "0", unitPrice: null, lineItemsTotal: null })
})
for (const subtotal of [
  undefined,
  null,
  "",
  "no price",
  "NaN",
  "Infinity",
  "1e3",
  "-1",
  0,
]) {
  test(`rejects missing or malformed subtotal ${subtotal} without falling back`, async () => {
    expect(() =>
      offerPrice({ ...old, subtotal } as unknown as Parameters<
        typeof offerPrice
      >[0]),
    ).toThrow("invalid offer subtotal")
    const api = createCircuithubApi({
      apiUrl: "https://fake.invalid",
      token: "fake",
      fetch: Object.assign(
        async () =>
          Response.json({
            offers: [
              { price: { subtotal, ...(subtotal === undefined ? {} : old) } },
            ],
          }),
        { preconnect: () => {} },
      ),
    })
    await expect(api.createQuote(24, 5)).rejects.toThrow(
      "invalid offer subtotal",
    )
  })
}
test("sorts exact offer subtotals and prints new fields, currency, nulls and unknown types", () => {
  const offer = (id: number, subtotal: string) => ({
    id,
    type: "future_product",
    service: `service-${id}`,
    checkoutUrl: `https://example.invalid/${id}`,
    price: {
      ...old,
      subtotal,
      unitPrice: id === 1 ? null : "0",
      lineItems: null,
      discounts: null,
    },
  })
  const output = formatCircuithubQuoteResult({
    projectName: "board",
    files: [],
    camReady: true,
    quotes: [
      {
        id: 1,
        type: "future_product",
        status: "ready",
        quantity: 1,
        currency: "EUR",
        offers: [
          offer(1, "9007199254740992.02"),
          offer(2, "9007199254740992.01"),
        ],
      },
    ],
  })
  expect(output.indexOf("service-2")).toBeLessThan(output.indexOf("service-1"))
  expect(output).toContain("EUR 0.00")
  expect(output).toContain("Unknown")
  expect(output).toContain("EUR 9,007,199,254,740,992.01")
  expect(output).not.toContain("$774")
  expect(output).toContain("Order (cheapest): https://example.invalid/2")
})

test("displays exact discount savings without recalculating the offer subtotal", () => {
  const output = formatCircuithubQuoteResult({
    projectName: "board",
    files: [],
    camReady: true,
    quotes: [
      {
        id: 1,
        status: "ready",
        quantity: 10,
        offers: [
          {
            id: 1,
            service: "priority",
            price: {
              subtotal: "774.45",
              unitPrice: "77.45",
              lineItemsTotal: "1180",
              lineItems: null,
              discounts: [{ type: "account", amount: "405.55" }],
            },
          },
        ],
      },
    ],
  })
  expect(output).toContain("-$405.55")
  expect(output).toContain("$774.45")
})
