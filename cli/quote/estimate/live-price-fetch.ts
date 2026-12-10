import type { FetchLike } from "@tscircuit/circuit-json-to-jlcpcb-quote"

import { jlcsearch, refreshJlcpcbPartPrice } from "../refresh-jlcpcb-part-price"

/** Refresh the requested part and reuse its price if the quote looks it up. */
export const createLivePriceFetch = async (
  lcsc: string,
  sessionToken: string,
): Promise<FetchLike> => {
  const part = await refreshJlcpcbPartPrice(lcsc, sessionToken)
  return async (input, init) => {
    const url = new URL(input)
    if (
      url.origin !== jlcsearch ||
      url.pathname !== "/components/list.json" ||
      url.searchParams.get("search") !== lcsc
    ) {
      return fetch(input, init)
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ components: [part] }),
    }
  }
}
