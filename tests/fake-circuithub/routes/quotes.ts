import type { FakeApiRequest, FakeCircuithubContext } from "../db"

export const handleQuotes = (
  { request, url, body }: FakeApiRequest,
  { db }: FakeCircuithubContext,
) => {
  if (request.method !== "POST" || url.pathname !== "/v1/quotes")
    return undefined
  const revisionId = Number(body?.revisionId)
  const quantity = Number(body?.quantity)
  const revision = db.revisions.get(revisionId)
  if (!revision)
    return Response.json(
      { code: "NOT_FOUND", error: "Revision not found" },
      { status: 404 },
    )
  const boards = 40 + quantity * 2
  // Like CircuitHub: before the board is measured (no trace gap yet),
  // Grid Proto is refused and the quote says why.
  const measured = revision.measured
  const quote = {
    id: db.nextQuoteId++,
    status: "ready",
    type: "assembled",
    quantity,
    currency: "USD",
    orderable: false,
    expiresAt: "2026-11-14T13:00:00Z",
    projectId: revision.projectId,
    revisionId,
    blockers: [{ code: "part_not_chosen", bomLineIds: [502] }],
    designFeedback: measured
      ? []
      : [
          {
            type: "grid_proto",
            summary: "This design doesn't qualify for Grid Proto.",
            reasons: [
              "The board's minimum trace gap has not been measured yet.",
            ],
          },
        ],
    offers: [
      {
        id: 1,
        service: "priority",
        fabricationCountry: "US",
        assemblyLine: "us_grid",
        checkoutUrl: `https://app.circuithub.example/order?quantity=${quantity}&offer=1`,
        shipDate: { earliest: "2026-11-18", latest: "2026-11-18" },
        price: {
          lineItems: [
            {
              type: "boards",
              label: "Boards",
              amount: boards.toFixed(2),
            },
            { type: "parts", label: "Parts", amount: "3.00" },
            { type: "assembly", label: "Assembly", amount: "100.00" },
          ],
          discounts: measured
            ? [
                {
                  type: "grid_proto",
                  label: "Grid Proto",
                  amount: "30.00",
                },
              ]
            : [],
          excludes: ["shipping", "tax"],
          manufacturingSubtotal: (boards + 103).toFixed(2),
          manufacturingTotal: (boards + (measured ? 73 : 103)).toFixed(2),
          manufacturingUnitPrice: (
            (boards + (measured ? 73 : 103)) /
            quantity
          ).toFixed(2),
        },
      },
      {
        id: 2,
        service: "flexible",
        fabricationCountry: "CN",
        assemblyLine: "us_grid",
        checkoutUrl: `https://app.circuithub.example/order?quantity=${quantity}&offer=2`,
        shipDate: { earliest: "2026-11-25", latest: "2026-11-27" },
        price: {
          lineItems: [
            { type: "boards", label: "Boards", amount: "20.00" },
            { type: "parts", label: "Parts", amount: "3.00" },
            { type: "assembly", label: "Assembly", amount: "80.00" },
          ],
          discounts: [],
          excludes: ["shipping", "tax"],
          manufacturingSubtotal: "103.00",
          manufacturingTotal: "103.00",
          manufacturingUnitPrice: (103 / quantity).toFixed(2),
        },
      },
    ],
  }
  db.quotes.set(quote.id, quote)
  return Response.json(quote)
}
