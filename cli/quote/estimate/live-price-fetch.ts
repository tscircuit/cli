import type { FetchLike } from "@tscircuit/circuit-json-to-jlcpcb-quote"

import { jlcsearch, refreshJlcpcbPartPrice } from "../refresh-jlcpcb-part-price"

/** Refresh the selected BOM part on its first exact lookup in this quote. */
export const createLivePriceFetch = (
  lcsc: string,
  sessionToken: string,
): FetchLike => {
  // Duplicate BOM lines and estimator retries share the same supplier request.
  let result: ReturnType<typeof refreshJlcpcbPartPrice> | undefined
  return (input, init) => {
    const url = new URL(input)
    if (
      url.origin !== jlcsearch ||
      url.pathname !== "/components/list.json" ||
      url.searchParams.get("search") !== lcsc
    ) {
      return fetch(input, init)
    }
    result ??= refreshJlcpcbPartPrice(lcsc, sessionToken)
    return result.then((part) => ({
      ok: true,
      status: 200,
      json: async () => ({ components: [part] }),
    }))
  }
}
