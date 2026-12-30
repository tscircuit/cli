const upstreamFetch = globalThis.fetch

globalThis.fetch = Object.assign(
  (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.origin !== "https://jlcsearch.tscircuit.com") {
      return upstreamFetch(input, init)
    }
    const fakeUrl = new URL(
      url.pathname + url.search,
      process.env.TEST_JLCSEARCH_URL,
    )
    return upstreamFetch(new Request(fakeUrl, request))
  },
  upstreamFetch,
)
