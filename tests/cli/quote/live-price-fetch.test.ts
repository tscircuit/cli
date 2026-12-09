import { expect, spyOn, test } from "bun:test"
import { createLivePriceFetch } from "cli/quote/estimate/live-price-fetch"

test("live quotes reuse confirmed misses and reject unverified prices and non-staff sessions", async () => {
  const network = spyOn(globalThis, "fetch")
  try {
    const lookup = createLivePriceFetch("fixture-session")
    const exact =
      "https://jlcsearch.tscircuit.com/components/list.json?search=C123"
    network.mockResolvedValueOnce(
      Response.json(
        { error: { error_code: "part_not_found" } },
        { status: 404 },
      ),
    )
    const results = await Promise.all([lookup(exact), lookup(exact)])
    expect(results.map((result) => result.status)).toEqual([404, 404])
    expect(
      (await lookup("https://jlcsearch.tscircuit.com/api/search?q=C123"))
        .status,
    ).toBe(404)
    expect(network).toHaveBeenCalledTimes(1)
    const external = "https://example.com/components/list.json?search=C123"
    network.mockResolvedValueOnce(Response.json({}))
    await lookup(external)
    expect(network).toHaveBeenLastCalledWith(external, undefined)

    const other =
      "https://jlcsearch.tscircuit.com/components/list.json?search=C456"
    network.mockResolvedValueOnce(
      Response.json({ components: [{ lcsc: 456, price: "1-:0.70" }] }),
    )
    await expect(lookup(other)).rejects.toThrow(
      "No verified JLCPCB price tiers",
    )
    network.mockResolvedValueOnce(Response.json({}, { status: 403 }))
    await expect(lookup(other)).rejects.toThrow(
      "requires a tscircuit staff account",
    )
  } finally {
    network.mockRestore()
  }
})
