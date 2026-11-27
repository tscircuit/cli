import { afterEach, beforeEach, expect, test } from "bun:test"
import { cliConfig } from "lib/cli-config"
import { fetchAccount } from "lib/registry-api/fetch-account"

const originalFetch = globalThis.fetch
const originalToken = process.env.TSCIRCUIT_TOKEN
const originalSkipFetch = process.env.TSCI_SKIP_ACCOUNT_FETCH
let originalConfig: typeof cliConfig.store

const mockFetch = (
  handler: (
    input: Parameters<typeof fetch>[0],
    init?: RequestInit,
  ) => Promise<Response> | Response,
) => {
  globalThis.fetch = Object.assign(
    (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
      Promise.resolve(handler(input, init)),
    { preconnect: originalFetch.preconnect },
  ) as typeof fetch
}

beforeEach(() => {
  originalConfig = { ...cliConfig.store }
  Reflect.deleteProperty(process.env, "TSCIRCUIT_TOKEN")
  Reflect.deleteProperty(process.env, "TSCI_SKIP_ACCOUNT_FETCH")
  cliConfig.clear()
  cliConfig.set("registryApiUrl", "https://registry.test")
})

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalToken === undefined) {
    Reflect.deleteProperty(process.env, "TSCIRCUIT_TOKEN")
  } else {
    process.env.TSCIRCUIT_TOKEN = originalToken
  }
  if (originalSkipFetch === undefined) {
    Reflect.deleteProperty(process.env, "TSCI_SKIP_ACCOUNT_FETCH")
  } else {
    process.env.TSCI_SKIP_ACCOUNT_FETCH = originalSkipFetch
  }
  cliConfig.clear()
  cliConfig.store = originalConfig
})

test("fetchAccount returns null by default on HTTP 503 and network failures for offline-tolerant callers", async () => {
  process.env.TSCIRCUIT_TOKEN = "env-token"

  mockFetch(() =>
    Response.json(
      {
        error: {
          error_code: "service_unavailable",
          message: "Simulated outage",
        },
      },
      { status: 503 },
    ),
  )
  expect(await fetchAccount()).toBeNull()

  mockFetch(() => Promise.reject(new TypeError("Unable to connect")))
  expect(await fetchAccount()).toBeNull()

  mockFetch(
    () =>
      new Response("not-json", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  )
  expect(await fetchAccount()).toBeNull()

  mockFetch(() => Response.json({}))
  expect(await fetchAccount()).toBeNull()
})

test("fetchAccount with throwOnError throws on HTTP 503, 401 session_expired, 403, and 429", async () => {
  process.env.TSCIRCUIT_TOKEN = "env-token"

  mockFetch(() =>
    Response.json(
      {
        error: {
          error_code: "service_unavailable",
          message: "Simulated outage",
        },
      },
      { status: 503 },
    ),
  )
  await expect(fetchAccount({ throwOnError: true })).rejects.toThrow(
    /FAIL \[503\].*service_unavailable: Simulated outage/s,
  )

  mockFetch(() =>
    Response.json(
      {
        error: {
          error_code: "session_expired",
          message: "Session expired",
        },
      },
      { status: 401 },
    ),
  )
  await expect(fetchAccount({ throwOnError: true })).rejects.toThrow(
    /Your tscircuit session has expired/,
  )

  mockFetch(() =>
    Response.json(
      { error: { error_code: "forbidden", message: "Access denied" } },
      { status: 403 },
    ),
  )
  await expect(fetchAccount({ throwOnError: true })).rejects.toThrow(
    /FAIL \[403\]/,
  )

  mockFetch(() =>
    Response.json(
      { error: { error_code: "rate_limited", message: "Too many requests" } },
      { status: 429 },
    ),
  )
  await expect(fetchAccount({ throwOnError: true })).rejects.toThrow(
    /FAIL \[429\]/,
  )
})

test("fetchAccount with throwOnError throws on network errors, malformed JSON, and missing account payloads", async () => {
  process.env.TSCIRCUIT_TOKEN = "env-token"

  mockFetch(() => Promise.reject(new TypeError("Unable to connect")))
  await expect(fetchAccount({ throwOnError: true })).rejects.toThrow(
    "Unable to connect",
  )

  mockFetch(
    () =>
      new Response("<html>bad gateway</html>", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  )
  await expect(fetchAccount({ throwOnError: true })).rejects.toThrow()

  mockFetch(() => Response.json({}))
  await expect(fetchAccount({ throwOnError: true })).rejects.toThrow(
    "Invalid response from registry API: missing account details",
  )

  mockFetch(() => Response.json({ account: null }))
  await expect(fetchAccount({ throwOnError: true })).rejects.toThrow(
    "Invalid response from registry API: missing account details",
  )

  mockFetch(() =>
    Response.json({
      error: { error_code: "internal_error", message: "Unexpected payload" },
    }),
  )
  await expect(fetchAccount({ throwOnError: true })).rejects.toThrow(
    "Invalid response from registry API: internal_error: Unexpected payload",
  )
})

test("fetchAccount returns valid account objects both with and without tscircuit_handle", async () => {
  process.env.TSCIRCUIT_TOKEN = "env-token"

  mockFetch(() =>
    Response.json({
      account: {
        account_id: "acc_no_handle",
        github_username: null,
        tscircuit_handle: null,
        personal_org_id: "org_1",
        created_at: "2026-01-01T00:00:00.000Z",
        email: "user@example.com",
      },
    }),
  )
  const accountWithoutHandle = await fetchAccount({ throwOnError: true })
  expect(accountWithoutHandle?.account_id).toBe("acc_no_handle")
  expect(accountWithoutHandle?.tscircuit_handle).toBeNull()

  mockFetch(() =>
    Response.json({
      account: {
        account_id: "acc_with_handle",
        github_username: "alice-gh",
        tscircuit_handle: "alice",
        personal_org_id: "org_2",
        created_at: "2026-01-01T00:00:00.000Z",
        email: "alice@example.com",
      },
    }),
  )
  const accountWithHandle = await fetchAccount({ throwOnError: true })
  expect(accountWithHandle?.account_id).toBe("acc_with_handle")
  expect(accountWithHandle?.tscircuit_handle).toBe("alice")
})

test("fetchAccount skips network calls when unauthenticated or TSCI_SKIP_ACCOUNT_FETCH=true", async () => {
  let called = false
  mockFetch(() => {
    called = true
    return Response.json({ account: { account_id: "acc_1" } })
  })

  expect(await fetchAccount({ throwOnError: true })).toBeNull()
  expect(called).toBe(false)

  process.env.TSCIRCUIT_TOKEN = "env-token"
  process.env.TSCI_SKIP_ACCOUNT_FETCH = "true"
  expect(await fetchAccount({ throwOnError: true })).toBeNull()
  expect(called).toBe(false)
})
