import { getSessionToken } from "lib/cli-config"

export const jlcsearch = "https://jlcsearch.tscircuit.com"

export const getPriceRefreshToken = () => {
  const sessionToken = getSessionToken()
  if (!sessionToken) {
    throw new Error(
      "Run `tsci auth login` or set TSCIRCUIT_TOKEN to refresh JLCPCB prices.",
    )
  }
  return sessionToken
}

export const refreshJlcpcbPartPrice = async (
  lcsc: string,
  sessionToken: string,
) => {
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
  const body: {
    components?: { lcsc: number; price: string; price_source?: string }[]
  } = await response.json()
  const part = body?.components?.find((item) => `C${item.lcsc}` === lcsc)
  if (
    part?.price_source !== "jlcpcb_website" ||
    typeof part.price !== "string" ||
    !part.price.trim()
  ) {
    throw new Error(`No verified JLCPCB price tiers were returned for ${lcsc}.`)
  }
  return part
}
