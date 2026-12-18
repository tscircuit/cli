import { afterEach, beforeEach, expect, test } from "bun:test"
import { cliConfig } from "lib/cli-config"
import { pushSnippet } from "lib/shared/push-snippet"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

const originalToken = process.env.TSCIRCUIT_TOKEN
const originalCwd = process.cwd()
let originalConfig: typeof cliConfig.store
let tmpDir: string
let snippetPath: string

beforeEach(() => {
  originalConfig = cliConfig.store
  delete process.env.TSCIRCUIT_TOKEN
  cliConfig.clear()
  tmpDir = mkdtempSync(path.join(tmpdir(), "tsci-push-account-error-"))
  snippetPath = "index.circuit.tsx"
  writeFileSync(
    path.join(tmpDir, "package.json"),
    JSON.stringify({
      name: "@tsci/test-user.handle-error-repro",
      version: "0.0.0",
    }),
  )
  writeFileSync(path.join(tmpDir, snippetPath), "export default () => null\n")
  process.chdir(tmpDir)
})

afterEach(() => {
  process.chdir(originalCwd)
  if (originalToken === undefined) {
    delete process.env.TSCIRCUIT_TOKEN
  } else {
    process.env.TSCIRCUIT_TOKEN = originalToken
  }
  cliConfig.store = originalConfig
  rmSync(tmpDir, { recursive: true, force: true })
})

test("push reports registry HTTP 503 instead of missing handle when TSCIRCUIT_TOKEN lookup fails", async () => {
  process.env.TSCIRCUIT_TOKEN = "placeholder-token"
  cliConfig.set("tscircuitHandle", "cached-handle-should-not-be-used")

  let requestCount = 0
  const server = Bun.serve({
    port: 0,
    fetch: (request) => {
      requestCount++
      expect(new URL(request.url).pathname).toBe("/accounts/get")
      return Response.json(
        {
          error: {
            error_code: "service_unavailable",
            message: "Simulated outage",
          },
        },
        { status: 503 },
      )
    },
  })
  cliConfig.set("registryApiUrl", server.url.toString())

  const errors: string[] = []
  let exitCode: number | undefined

  try {
    await pushSnippet({
      filePath: snippetPath,
      onError: (msg) => errors.push(msg),
      onExit: (code) => {
        exitCode = code
      },
    })
  } finally {
    server.stop()
  }

  expect(requestCount).toBe(1)
  expect(exitCode).toBe(1)
  expect(errors.join("\n")).toContain(
    "Could not verify your account for publishing:",
  )
  expect(errors.join("\n")).toContain("503")
  expect(errors.join("\n")).toContain("service_unavailable")
  expect(errors.join("\n")).not.toContain(
    "You need to set your tscircuit handle",
  )
})

test("push preserves expired-session guidance when TSCIRCUIT_TOKEN lookup returns 401 session_expired", async () => {
  process.env.TSCIRCUIT_TOKEN = "expired-token"

  const server = Bun.serve({
    port: 0,
    fetch: () =>
      Response.json(
        {
          error: {
            error_code: "session_expired",
            message: "Session has expired",
          },
        },
        { status: 401 },
      ),
  })
  cliConfig.set("registryApiUrl", server.url.toString())

  const errors: string[] = []
  let exitCode: number | undefined

  try {
    await pushSnippet({
      filePath: snippetPath,
      onError: (msg) => errors.push(msg),
      onExit: (code) => {
        exitCode = code
      },
    })
  } finally {
    server.stop()
  }

  expect(exitCode).toBe(1)
  expect(errors.join("\n")).toContain(
    "Could not verify your account for publishing:",
  )
  expect(errors.join("\n")).toContain("Your tscircuit session has expired")
  expect(errors.join("\n")).not.toContain(
    "You need to set your tscircuit handle",
  )
})

test("push reports network failure instead of missing handle when registry is unreachable", async () => {
  process.env.TSCIRCUIT_TOKEN = "placeholder-token"

  const server = Bun.serve({
    port: 0,
    fetch: () => new Response("ok"),
  })
  const closedUrl = server.url.toString()
  server.stop(true)
  cliConfig.set("registryApiUrl", closedUrl)

  const errors: string[] = []
  let exitCode: number | undefined

  await pushSnippet({
    filePath: snippetPath,
    onError: (msg) => errors.push(msg),
    onExit: (code) => {
      exitCode = code
    },
  })

  expect(exitCode).toBe(1)
  expect(errors.join("\n")).toContain(
    "Could not verify your account for publishing:",
  )
  expect(errors.join("\n")).not.toContain(
    "You need to set your tscircuit handle",
  )
})

test("push reports malformed response instead of missing handle when /accounts/get omits account", async () => {
  process.env.TSCIRCUIT_TOKEN = "placeholder-token"

  const server = Bun.serve({
    port: 0,
    fetch: () => Response.json({ ok: true }),
  })
  cliConfig.set("registryApiUrl", server.url.toString())

  const errors: string[] = []
  let exitCode: number | undefined

  try {
    await pushSnippet({
      filePath: snippetPath,
      onError: (msg) => errors.push(msg),
      onExit: (code) => {
        exitCode = code
      },
    })
  } finally {
    server.stop()
  }

  expect(exitCode).toBe(1)
  expect(errors.join("\n")).toContain(
    "Could not verify your account for publishing:",
  )
  expect(errors.join("\n")).toContain("Malformed response")
  expect(errors.join("\n")).not.toContain(
    "You need to set your tscircuit handle",
  )
})

test("push still reports missing handle when account lookup succeeds without a handle", async () => {
  process.env.TSCIRCUIT_TOKEN = "placeholder-token"

  const server = Bun.serve({
    port: 0,
    fetch: () =>
      Response.json({
        account: {
          account_id: "account-without-handle",
          tscircuit_handle: null,
        },
      }),
  })
  cliConfig.set("registryApiUrl", server.url.toString())

  const errors: string[] = []
  let exitCode: number | undefined

  try {
    await pushSnippet({
      filePath: snippetPath,
      onError: (msg) => errors.push(msg),
      onExit: (code) => {
        exitCode = code
      },
    })
  } finally {
    server.stop()
  }

  expect(exitCode).toBe(1)
  expect(errors).toEqual([
    "You need to set your tscircuit handle to publish packages",
  ])
})
