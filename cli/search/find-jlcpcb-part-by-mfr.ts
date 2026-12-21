import { getPlatformFetch } from "lib/shared/get-platform-fetch"
import { getPartsEngineBaseUrl } from "lib/shared/parts-engine-base-urls"

export interface JlcpcbPartForMfr {
  lcsc: number
  // null when jlcsearch has no fresh JLCPCB stock check
  stock: number | null
}

/**
 * Finds the JLCPCB part with exactly this manufacturer part number, or null
 * when JLCPCB does not list it.
 */
export const findJlcpcbPartByMfr = async ({
  mfr,
  signal,
}: {
  mfr: string
  signal: AbortSignal
}): Promise<JlcpcbPartForMfr | null> => {
  const baseUrl = getPartsEngineBaseUrl(
    "jlcsearch",
    "https://jlcsearch.tscircuit.com",
  )
  const response = await getPlatformFetch()(
    `${baseUrl}/api/search?limit=10&q=${encodeURIComponent(mfr)}`,
    { signal },
  )
  if (!response.ok)
    throw new Error(`JLCPCB search failed (HTTP ${response.status})`)
  const { components } = (await response.json()) as {
    components: Array<{ lcsc: number; mfr: string; stock: number | null }>
  }
  const part = components.find(
    (component) => component.mfr.toLowerCase() === mfr.toLowerCase(),
  )
  return part ? { lcsc: part.lcsc, stock: part.stock } : null
}
