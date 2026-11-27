import { afterEach, beforeEach, expect, spyOn, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { registerAuthLogin } from "cli/auth/login/register"
import { registerAuthWhoami } from "cli/auth/whoami/register"
import { Command } from "commander"
import { cliConfig } from "lib/cli-config"
import { pushSnippet } from "lib/shared/push-snippet"

const originalFetch = globalThis.fetch
const originalToken = process.env.TSCIRCUIT_TOKEN
const originalSkipFetch = process.env.TSCI_SKIP_ACCOUNT_FETCH
const originalCwd = process.cwd()
const originalExitCode = process.exitCode ?? 0
let originalConfig: typeof cliConfig.store
let tempDirs: string[] = []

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

const createTempProject = (packageName = "@tsci/alice.demo-board") => {
  const dir = mkdtempSync(path.join(tmpdir(), "tsci-push-account-"))
  tempDirs.push(dir)
  writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: packageName, version: "0.1.0" }),
  )
  writeFileSync(
    path.join(dir, "index.circuit.tsx"),
    "export default () => null\n",
  )
  return dir
}

const getRequestPathname = (input: Parameters<typeof fetch>[0]) => {
  const url =
    typeof input === "string" || input instanceof URL
      ? String(input)
      : input.url
  return new URL(url).pathname
}

beforeEach(() => {
  originalConfig = { ...cliConfig.store }
  tempDirs = []
  Reflect.deleteProperty(process.env, "TSCIRCUIT_TOKEN")
  Reflect.deleteProperty(process.env, "TSCI_SKIP_ACCOUNT_FETCH")
  process.exitCode = 0
  cliConfig.clear()
  cliConfig.set("registryApiUrl", "https://registry.test")
})

afterEach(() => {
  process.chdir(originalCwd)
  globalThis.fetch = originalFetch
  process.exitCode = originalExitCode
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
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("pushSnippet reports registry 503 error instead of missing handle and ignores cached handle", async () => {
  const projectDir = createTempProject()
  process.chdir(projectDir)
  process.env.TSCIRCUIT_TOKEN = "env-token"
  cliConfig.set("tscircuitHandle", "cached-handle")
  cliConfig.set("accountId", "cached-account")

  const requestedPaths: string[] = []
  mockFetch((input) => {
    const pathname = getRequestPathname(input)
    requestedPaths.push(pathname)
    if (pathname === "/accounts/get") {
      return Response.json(
        {
          error: {
            error_code: "service_unavailable",
            message: "Simulated outage",
          },
        },
        { status: 503 },
      )
    }
    throw new Error(`Unexpected request to ${pathname}`)
  })

  const errors: string[] = []
  let exitCode: number | undefined
  await pushSnippet({
    filePath: "index.circuit.tsx",
    log: () => {},
    onSuccess: () => {},
    onError: (message) => errors.push(message),
    onExit: (code) => {
      exitCode = code
    },
  })

  expect(exitCode).toBe(1)
  expect(requestedPaths).toEqual(["/accounts/get"])
  expect(errors).toHaveLength(1)
  expect(errors[0]).toContain("Could not verify your account for publishing:")
  expect(errors[0]).toContain("FAIL [503]")
  expect(errors[0]).toContain("service_unavailable: Simulated outage")
  expect(errors[0]).not.toContain(
    "You need to set your tscircuit handle to publish packages",
  )
})

test("pushSnippet preserves session_expired guidance when account lookup returns 401", async () => {
  const projectDir = createTempProject()
  process.chdir(projectDir)
  process.env.TSCIRCUIT_TOKEN = "expired-env-token"

  mockFetch((input) => {
    const pathname = getRequestPathname(input)
    if (pathname === "/accounts/get") {
      return Response.json(
        {
          error: {
            error_code: "session_expired",
            message: "Session expired",
          },
        },
        { status: 401 },
      )
    }
    throw new Error(`Unexpected request to ${pathname}`)
  })

  const errors: string[] = []
  let exitCode: number | undefined
  await pushSnippet({
    filePath: "index.circuit.tsx",
    log: () => {},
    onSuccess: () => {},
    onError: (message) => errors.push(message),
    onExit: (code) => {
      exitCode = code
    },
  })

  expect(exitCode).toBe(1)
  expect(errors).toHaveLength(1)
  expect(errors[0]).toContain("Could not verify your account for publishing:")
  expect(errors[0]).toContain("Your tscircuit session has expired")
  expect(errors[0]).toContain("tsci logout")
  expect(errors[0]).not.toContain(
    "You need to set your tscircuit handle to publish packages",
  )
})

test("pushSnippet reports clear error on network failure and malformed responses", async () => {
  const projectDir = createTempProject()
  process.chdir(projectDir)
  process.env.TSCIRCUIT_TOKEN = "env-token"

  mockFetch(() => Promise.reject(new TypeError("Connection refused")))
  const networkErrors: string[] = []
  let networkExitCode: number | undefined
  await pushSnippet({
    filePath: "index.circuit.tsx",
    log: () => {},
    onSuccess: () => {},
    onError: (message) => networkErrors.push(message),
    onExit: (code) => {
      networkExitCode = code
    },
  })

  expect(networkExitCode).toBe(1)
  expect(networkErrors).toHaveLength(1)
  expect(networkErrors[0]).toContain(
    "Could not verify your account for publishing:",
  )
  expect(networkErrors[0]).toContain("Connection refused")
  expect(networkErrors[0]).not.toContain(
    "You need to set your tscircuit handle to publish packages",
  )

  mockFetch(() => Response.json({}))
  const malformedErrors: string[] = []
  let malformedExitCode: number | undefined
  await pushSnippet({
    filePath: "index.circuit.tsx",
    log: () => {},
    onSuccess: () => {},
    onError: (message) => malformedErrors.push(message),
    onExit: (code) => {
      malformedExitCode = code
    },
  })

  expect(malformedExitCode).toBe(1)
  expect(malformedErrors).toHaveLength(1)
  expect(malformedErrors[0]).toContain(
    "Could not verify your account for publishing:",
  )
  expect(malformedErrors[0]).toContain("missing account details")
  expect(malformedErrors[0]).not.toContain(
    "You need to set your tscircuit handle to publish packages",
  )
})

test("pushSnippet reports missing handle when account lookup succeeds without tscircuit_handle", async () => {
  const projectDir = createTempProject()
  process.chdir(projectDir)
  process.env.TSCIRCUIT_TOKEN = "env-token"

  mockFetch((input) => {
    const pathname = getRequestPathname(input)
    if (pathname === "/accounts/get") {
      return Response.json({
        account: {
          account_id: "acc_no_handle",
          github_username: null,
          tscircuit_handle: null,
          personal_org_id: "org_1",
          created_at: "2026-01-01T00:00:00.000Z",
          email: "user@example.com",
        },
      })
    }
    throw new Error(`Unexpected request to ${pathname}`)
  })

  const errors: string[] = []
  let exitCode: number | undefined
  await pushSnippet({
    filePath: "index.circuit.tsx",
    log: () => {},
    onSuccess: () => {},
    onError: (message) => errors.push(message),
    onExit: (code) => {
      exitCode = code
    },
  })

  expect(exitCode).toBe(1)
  expect(errors).toEqual([
    "You need to set your tscircuit handle to publish packages",
  ])
})

test("pushSnippet proceeds past account validation when account lookup returns tscircuit_handle", async () => {
  const projectDir = createTempProject("demo-board")
  process.chdir(projectDir)
  process.env.TSCIRCUIT_TOKEN = "env-token"

  const requestedPaths: string[] = []
  let releaseListBody: Record<string, unknown> | undefined
  mockFetch(async (input, init) => {
    const pathname = getRequestPathname(input)
    requestedPaths.push(pathname)
    if (pathname === "/accounts/get") {
      return Response.json({
        account: {
          account_id: "acc_alice",
          github_username: "alice-gh",
          tscircuit_handle: "alice",
          personal_org_id: "org_alice",
          created_at: "2026-01-01T00:00:00.000Z",
          email: "alice@example.com",
        },
      })
    }
    if (pathname === "/package_releases/list") {
      const bodyText =
        input instanceof Request
          ? await input.clone().text()
          : typeof init?.body === "string"
            ? init.body
            : "{}"
      releaseListBody = JSON.parse(bodyText)
      return Response.json({ package_releases: [] })
    }
    if (pathname === "/packages/get") {
      return Response.json({ package: { name: "alice/demo-board" } })
    }
    if (pathname === "/package_releases/get") {
      return Response.json(
        { error: { error_code: "package_release_not_found" } },
        { status: 404 },
      )
    }
    if (pathname === "/package_releases/create") {
      return Response.json({
        package_release: { version: "0.1.0" },
      })
    }
    if (pathname === "/package_files/upload_archive") {
      return Response.json({ ok: true })
    }
    if (pathname === "/package_releases/update") {
      return Response.json({ ok: true })
    }
    throw new Error(`Unexpected request to ${pathname}`)
  })

  const errors: string[] = []
  const successes: string[] = []
  let exitCode: number | undefined
  await pushSnippet({
    filePath: "index.circuit.tsx",
    log: () => {},
    onSuccess: (message) => successes.push(message),
    onError: (message) => errors.push(message),
    onExit: (code) => {
      exitCode = code
    },
  })

  expect(exitCode).toBe(0)
  expect(errors).toEqual([])
  expect(requestedPaths[0]).toBe("/accounts/get")
  expect(requestedPaths).toContain("/package_releases/list")
  expect(releaseListBody).toEqual({ package_name: "alice/demo-board" })
  expect(successes[0]).toContain('"@tsci/alice.demo-board@0.1.0" published!')
})

test("auth whoami reports account lookup failures with nonzero exit code instead of @(not set)", async () => {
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

  const program = new Command()
  program.command("auth")
  registerAuthWhoami(program)

  const logSpy = spyOn(console, "log").mockImplementation(() => {})
  const errorSpy = spyOn(console, "error").mockImplementation(() => {})
  try {
    await program.parseAsync(["auth", "whoami"], { from: "user" })
    expect(process.exitCode).toBe(1)
    expect(logSpy).not.toHaveBeenCalled()
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(String(errorSpy.mock.calls[0]?.[0])).toContain(
      "Failed to fetch account details:",
    )
    expect(String(errorSpy.mock.calls[0]?.[0])).toContain("FAIL [503]")
  } finally {
    logSpy.mockRestore()
    errorSpy.mockRestore()
  }
})

test("auth login stays offline-tolerant and avoids printing @undefined when account lookup fails", async () => {
  process.env.TSCIRCUIT_TOKEN = "env-token"
  cliConfig.set("tscircuitHandle", "cached-handle")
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

  const program = new Command()
  program.command("auth")
  registerAuthLogin(program)

  const logSpy = spyOn(console, "log").mockImplementation(() => {})
  const errorSpy = spyOn(console, "error").mockImplementation(() => {})
  try {
    await program.parseAsync(["auth", "login"], { from: "user" })
    expect(process.exitCode).toBe(0)
    expect(errorSpy).not.toHaveBeenCalled()
    expect(logSpy).toHaveBeenCalledTimes(1)
    const output = String(logSpy.mock.calls[0]?.[0])
    expect(output).toContain("Already logged in!")
    expect(output).not.toContain("@undefined")
    expect(output).not.toContain("cached-handle")
  } finally {
    logSpy.mockRestore()
    errorSpy.mockRestore()
  }
})

test("auth whoami prints @(not set) when account lookup succeeds without a handle", async () => {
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

  const program = new Command()
  program.command("auth")
  registerAuthWhoami(program)

  const logSpy = spyOn(console, "log").mockImplementation(() => {})
  const errorSpy = spyOn(console, "error").mockImplementation(() => {})
  try {
    await program.parseAsync(["auth", "whoami"], { from: "user" })
    expect(process.exitCode).toBe(0)
    expect(errorSpy).not.toHaveBeenCalled()
    const output = logSpy.mock.calls.map((args) => String(args[0])).join("\n")
    expect(output).toContain("Logged in user:")
    expect(output).toContain("(not set)")
    expect(output).toContain("acc_no_handle")
  } finally {
    logSpy.mockRestore()
    errorSpy.mockRestore()
  }
})
