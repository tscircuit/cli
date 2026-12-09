import type { FetchLike } from "@tscircuit/circuit-json-to-jlcpcb-quote"

const jlcsearch = "https://jlcsearch.tscircuit.com"

/** Use the quote library's fetch hook for authenticated exact-part lookups. */
export const createLivePriceFetch = (
  sessionToken: string | undefined,
): FetchLike => {
  if (!sessionToken) {
    throw new Error(
      "Run `tsci auth login` or set TSCIRCUIT_TOKEN to refresh JLCPCB prices.",
    )
  }

  let sessionError: Error | undefined
  const refresh = async (lcsc: string) => {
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
      sessionError = new Error(
        response.status === 401
          ? "Your tscircuit session is invalid. Run `tsci auth login`."
          : "Refreshing JLCPCB prices requires a tscircuit staff account.",
      )
      throw sessionError
    }

    if (!response.ok && response.status !== 404) {
      throw new Error(
        `Live price refresh for ${lcsc} returned HTTP ${response.status}.`,
      )
    }
    const body = await response.json()
    const part = body?.components?.find(
      (item: { lcsc: number }) => `C${item.lcsc}` === lcsc,
    )
    const missing =
      response.status === 404 && body?.error?.error_code === "part_not_found"
    if (
      !missing &&
      !(
        response.ok &&
        part?.price_source === "jlcpcb_website" &&
        typeof part.price === "string" &&
        part.price.trim()
      )
    ) {
      throw new Error(
        `No verified JLCPCB price tiers were returned for ${lcsc}.`,
      )
    }
    return { ok: response.ok, status: response.status, json: async () => body }
  }

  // Share one observation across BOM lines and the estimator's numeric search
  // fallback. A confirmed missing part stays missing for this estimate.
  const prices = new Map<string, ReturnType<typeof refresh>>()
  return (input, init) => {
    const url = new URL(input)
    const lcsc =
      url.pathname === "/components/list.json"
        ? url.searchParams.get("search")
        : url.pathname === "/api/search"
          ? url.searchParams.get("q")
          : null
    if (url.origin !== jlcsearch || !lcsc || !/^C[1-9]\d*$/.test(lcsc)) {
      return fetch(input, init)
    }
    if (sessionError) throw sessionError
    const existing = prices.get(lcsc)
    if (existing) return existing
    const pending = refresh(lcsc).catch((error) => {
      prices.delete(lcsc)
      throw error
    })
    prices.set(lcsc, pending)
    return pending
  }
}
