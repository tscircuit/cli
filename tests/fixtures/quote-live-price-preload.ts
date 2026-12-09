import { appendFileSync } from "node:fs"

const upstreamFetch = globalThis.fetch
const expectedToken = await Bun.file("fixture-session-token").text()
globalThis.fetch = Object.assign(
  async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.origin !== "https://jlcsearch.tscircuit.com")
      return upstreamFetch(input, init)
    const refresh = url.searchParams.get("refresh_price") === "true"
    const lcsc = url.searchParams.get("search")
    const authorization = request.headers.get("authorization")
    appendFileSync(
      "quote-requests.jsonl",
      JSON.stringify({
        path: url.pathname,
        lcsc,
        method: request.method,
        refresh,
        authenticated: authorization !== null,
      }) + "\n",
    )
    if (url.pathname.startsWith("/api/easyeda_components/"))
      return Response.json({}, { status: 404 })
    if (url.pathname !== "/components/list.json")
      throw new Error("Unexpected part request")
    if (lcsc === "C7519") {
      return Response.json({
        components: [
          {
            lcsc: 7519,
            mfr: "USBLC6-2SC6",
            package: "SOT-23-6",
            price: "1-:0.12",
          },
        ],
      })
    }
    if (
      refresh &&
      (authorization !== `Bearer ${expectedToken}` ||
        request.redirect !== "error")
    ) {
      return Response.json({}, { status: 403 })
    }
    return Response.json({
      components: [
        {
          lcsc: 2060769,
          mfr: "INA240A1DR",
          package: "SOIC-8",
          stock: 14303,
          price: refresh ? "1-29:4.8621,30-:4.2372" : "1-:0.7049",
          ...(refresh && {
            price_source: "jlcpcb_website",
            price_checked_at: "2026-12-09T12:12:00Z",
          }),
        },
      ],
    })
  },
  upstreamFetch,
)
