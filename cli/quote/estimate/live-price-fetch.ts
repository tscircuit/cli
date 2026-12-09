import type { FetchLike } from "@tscircuit/circuit-json-to-jlcpcb-quote"

const jlcsearch = "https://jlcsearch.tscircuit.com"

/** Refresh the selected BOM part on its first exact lookup in this quote. */
export const createLivePriceFetch = (
  lcsc: string,
  sessionToken: string | undefined,
): FetchLike => {
  if (!sessionToken) {
    throw new Error(
      "Run `tsci auth login` or set TSCIRCUIT_TOKEN to refresh JLCPCB prices.",
    )
  }

  const refresh = async () => {
    const url = new URL("/components/list.json", jlcsearch)
    url.search = new URLSearchParams({
      search: lcsc,
      full: "true",
      limit: "5",
      refresh_price: "true",
    }).toString()
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${sessionToken}` },
      redirect: "error",
    })
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        response.status === 401
          ? "Your tscircuit session is invalid. Run `tsci auth login`."
          : "Refreshing JLCPCB prices requires a tscircuit staff account.",
      )
    }

    if (response.status === 404) {
      const body = await response.json()
      if (body?.error?.error_code === "part_not_found") {
        throw new Error(`JLCPCB could not find ${lcsc} for a price refresh.`)
      }
    }
    if (!response.ok) {
      throw new Error(
        `Live price refresh for ${lcsc} returned HTTP ${response.status}.`,
      )
    }
    const body = await response.json()
    const part = body?.components?.find(
      (item: { lcsc: number }) => `C${item.lcsc}` === lcsc,
    )
    if (
      part?.price_source !== "jlcpcb_website" ||
      typeof part.price !== "string" ||
      !part.price.trim()
    ) {
      throw new Error(
        `No verified JLCPCB price tiers were returned for ${lcsc}.`,
      )
    }
    return { ok: response.ok, status: response.status, json: async () => body }
  }

  // Duplicate BOM lines and estimator retries share the same supplier request.
  let result: ReturnType<typeof refresh> | undefined
  return (input, init) => {
    const url = new URL(input)
    if (
      url.origin !== jlcsearch ||
      url.pathname !== "/components/list.json" ||
      url.searchParams.get("search") !== lcsc
    ) {
      return fetch(input, init)
    }
    return (result ??= refresh())
  }
}
