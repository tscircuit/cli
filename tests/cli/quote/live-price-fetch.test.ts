import { expect, spyOn, test } from "bun:test"
import { createLivePriceFetch } from "cli/quote/estimate/live-price-fetch"

test("only the selected part can trigger a refresh and failed refreshes are sent once", async () => {
  const network = spyOn(globalThis, "fetch")
  try {
    const lookup = createLivePriceFetch("C123", "fixture-session")
    const exact =
      "https://jlcsearch.tscircuit.com/components/list.json?search=C123"
    network.mockResolvedValueOnce(
      Response.json(
        { error: { error_code: "part_not_found" } },
        { status: 404 },
      ),
    )
    await expect(lookup(exact)).rejects.toThrow("JLCPCB could not find C123")
    await expect(lookup(exact)).rejects.toThrow("JLCPCB could not find C123")
    expect(network).toHaveBeenCalledTimes(1)
    const external = "https://example.com/components/list.json?search=C123"
    network.mockResolvedValueOnce(Response.json({}))
    await lookup(external)
    expect(network).toHaveBeenLastCalledWith(external, undefined)

    const other =
      "https://jlcsearch.tscircuit.com/components/list.json?search=C456"
    network.mockResolvedValueOnce(Response.json({}))
    await lookup(other)
    expect(network).toHaveBeenLastCalledWith(other, undefined)
    network.mockResolvedValueOnce(
      Response.json({ components: [{ lcsc: 456, price: "1-:0.70" }] }),
    )
    await expect(
      createLivePriceFetch("C456", "fixture-session")(other),
    ).rejects.toThrow("No verified JLCPCB price tiers")
    network.mockResolvedValueOnce(Response.json({}, { status: 403 }))
    await expect(
      createLivePriceFetch("C456", "fixture-session")(other),
    ).rejects.toThrow("requires a tscircuit staff account")
  } finally {
    network.mockRestore()
  }
})
