const optionsFile = Bun.file("power-reference-fixture.json")
const options: { unavailable?: boolean } = (await optionsFile.exists())
  ? await optionsFile.json()
  : {}
const upstreamFetch = globalThis.fetch
globalThis.fetch = Object.assign(
  async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    if (options.unavailable && url.pathname.endsWith("/packages/search"))
      return Response.json(
        {
          error: { error_code: "unavailable", message: "Registry unavailable" },
        },
        { status: 503 },
      )
    return upstreamFetch(input, init)
  },
  upstreamFetch,
)
