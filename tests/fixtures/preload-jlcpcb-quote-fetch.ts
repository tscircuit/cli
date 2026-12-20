/** Offline one-part catalog for the assembled-weight CLI regression. */
globalThis.fetch = new Proxy(globalThis.fetch, {
  apply(target, thisArg, args) {
    const input = args[0]
    const url = new URL(input instanceof Request ? input.url : String(input))
    if (url.hostname !== "jlcsearch.tscircuit.com") {
      return Reflect.apply(target, thisArg, args)
    }
    if (
      ["/api/search", "/components/list.json"].includes(url.pathname) &&
      (url.searchParams.get("q") ?? url.searchParams.get("search")) === "C25744"
    ) {
      return Promise.resolve(
        Response.json({
          components: [
            {
              lcsc: 25744,
              mfr: "TEST-10K",
              package: "0402",
              is_basic: true,
              is_preferred: false,
              stock: 100000,
              price:
                url.pathname === "/components/list.json" ? "1-:0.001" : 0.001,
            },
          ],
        }),
      )
    }
    if (url.pathname === "/api/easyeda_components/C25744") {
      return Promise.resolve(
        Response.json({
          easyeda_component_details: {
            easyeda_json: {
              packageDetail: {
                dataStr: {
                  shape: ["PAD~RECT~0~0~1~1~1~~1", "PAD~RECT~0~0~1~1~1~~2"],
                },
              },
            },
          },
        }),
      )
    }
    throw new Error(
      `Unexpected catalog request in offline quote test: ${url.pathname}`,
    )
  },
})
