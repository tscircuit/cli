import { afterEach, beforeEach, expect, test } from "bun:test"
import { writeFileSync } from "node:fs"
import path from "node:path"
import { getCliConfig } from "lib/cli-config"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

const originalToken = process.env.TSCIRCUIT_TOKEN
const originalSkipFetch = process.env.TSCI_SKIP_ACCOUNT_FETCH

beforeEach(() => {
  delete process.env.TSCIRCUIT_TOKEN
  delete process.env.TSCI_SKIP_ACCOUNT_FETCH
})

afterEach(() => {
  if (originalToken === undefined) {
    delete process.env.TSCIRCUIT_TOKEN
  } else {
    process.env.TSCIRCUIT_TOKEN = originalToken
  }
  if (originalSkipFetch === undefined) {
    delete process.env.TSCI_SKIP_ACCOUNT_FETCH
  } else {
    process.env.TSCI_SKIP_ACCOUNT_FETCH = originalSkipFetch
  }
})

const setupMockPushFixture = async (
  handler: (request: Request) => Response | Promise<Response>,
) => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const server = Bun.serve({
    port: 0,
    fetch: handler,
  })
  const config = getCliConfig({ configDir: path.join(tmpDir, ".config") })
  config.set("registryApiUrl", server.url.toString())
  config.set("tscircuitHandle", "cached-handle")
  config.set("accountId", "saved-account-a")
  config.set("sessionId", "saved-session-a")

  writeFileSync(
    path.join(tmpDir, "index.circuit.tsx"),
    "export default () => null",
  )
  writeFileSync(
    path.join(tmpDir, "package.json"),
    JSON.stringify({ name: "@tsci/test-user.pkg", version: "1.0.0" }),
  )

  return { tmpDir, runCommand, server, config }
}

test("push reports registry error on HTTP 503 instead of missing handle", async () => {
  const { runCommand, server } = await setupMockPushFixture(() =>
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

  process.env.TSCIRCUIT_TOKEN = "env-token"
  try {
    const { stderr, stdout, exitCode } = await runCommand("tsci push")
    const combined = `${stdout}\n${stderr}`

    expect(exitCode).toBe(1)
    expect(combined).toContain("Could not verify your account for publishing:")
    expect(combined).toContain("503")
    expect(combined).toContain("Simulated outage")
    expect(combined).not.toContain(
      "You need to set your tscircuit handle to publish packages",
    )
  } finally {
    server.stop()
  }
}, 30_000)

test("push preserves expired session guidance on 401 session_expired", async () => {
  const { runCommand, server } = await setupMockPushFixture(() =>
    Response.json(
      {
        error: {
          error_code: "session_expired",
          message: "Token expired",
        },
      },
      { status: 401 },
    ),
  )

  process.env.TSCIRCUIT_TOKEN = "expired-token"
  try {
    const { stderr, stdout, exitCode } = await runCommand("tsci push")
    const combined = `${stdout}\n${stderr}`

    expect(exitCode).toBe(1)
    expect(combined).toContain("Could not verify your account for publishing:")
    expect(combined).toContain("Your tscircuit session has expired")
    expect(combined).not.toContain(
      "You need to set your tscircuit handle to publish packages",
    )
  } finally {
    server.stop()
  }
}, 30_000)

test("push rejects malformed account payloads ({}, [], missing account, non-string handle)", async () => {
  for (const [payload, expectedReason] of [
    [{ ok: true }, "missing account_id"],
    [{ account: [] }, "missing account_id"],
    [{ account: {} }, "missing account_id"],
    [
      { account: { account_id: "acct_1", tscircuit_handle: 42 } },
      "tscircuit_handle must be a string",
    ],
  ] as const) {
    const { runCommand, server } = await setupMockPushFixture(() =>
      Response.json(payload, { status: 200 }),
    )

    process.env.TSCIRCUIT_TOKEN = "env-token"
    try {
      const { stderr, stdout, exitCode } = await runCommand("tsci push")
      const combined = `${stdout}\n${stderr}`

      expect(exitCode).toBe(1)
      expect(combined).toContain(
        "Could not verify your account for publishing:",
      )
      expect(combined).toContain(expectedReason)
      expect(combined).not.toContain(
        "You need to set your tscircuit handle to publish packages",
      )
    } finally {
      server.stop()
    }
  }
}, 30_000)

test("push distinguishes skipped account lookup from missing handle", async () => {
  let requests = 0
  const { runCommand, server } = await setupMockPushFixture(() => {
    requests++
    return Response.json({ account: { account_id: "acct_1" } })
  })

  process.env.TSCIRCUIT_TOKEN = "env-token"
  process.env.TSCI_SKIP_ACCOUNT_FETCH = "true"
  try {
    const { stderr, stdout, exitCode } = await runCommand("tsci push")
    const combined = `${stdout}\n${stderr}`

    expect(exitCode).toBe(1)
    expect(requests).toBe(0)
    expect(combined).toContain("TSCI_SKIP_ACCOUNT_FETCH")
    expect(combined).not.toContain(
      "You need to set your tscircuit handle to publish packages",
    )
  } finally {
    server.stop()
  }
}, 30_000)

test("push still reports missing handle when account lookup succeeds without handle", async () => {
  const { runCommand, server } = await setupMockPushFixture(() =>
    Response.json(
      {
        account: {
          account_id: "acct_no_handle",
          tscircuit_handle: null,
        },
      },
      { status: 200 },
    ),
  )

  process.env.TSCIRCUIT_TOKEN = "env-token"
  try {
    const { stderr, stdout, exitCode } = await runCommand("tsci push")
    const combined = `${stdout}\n${stderr}`

    expect(exitCode).toBe(1)
    expect(combined).toContain(
      "You need to set your tscircuit handle to publish packages",
    )
  } finally {
    server.stop()
  }
}, 30_000)

test("auth whoami does not mix saved session identity with TSCIRCUIT_TOKEN", async () => {
  const { runCommand, server } = await setupMockPushFixture(() =>
    Response.json({
      account: {
        account_id: "env-account-b",
        tscircuit_handle: "env-handle-b",
      },
    }),
  )

  process.env.TSCIRCUIT_TOKEN = "env-token-b"
  try {
    const whoami = await runCommand("tsci auth whoami")
    expect(whoami.exitCode).toBe(0)
    expect(whoami.stdout).toContain("@env-handle-b")
    expect(whoami.stdout).toContain("env-account-b")
    expect(whoami.stdout).not.toContain("saved-session-a")
    expect(whoami.stdout).not.toContain("saved-account-a")

    process.env.TSCI_SKIP_ACCOUNT_FETCH = "true"
    const whoamiSkipped = await runCommand("tsci auth whoami")
    expect(whoamiSkipped.exitCode).toBe(0)
    expect(whoamiSkipped.stdout).not.toContain("saved-account-a")
    expect(whoamiSkipped.stdout).not.toContain("saved-session-a")
    expect(whoamiSkipped.stdout).not.toContain("cached-handle")
  } finally {
    server.stop()
  }
}, 30_000)

test("auth whoami exits nonzero on account lookup error and login avoids @undefined", async () => {
  const { runCommand, server, config } = await setupMockPushFixture(() =>
    Response.json(
      {
        error: {
          error_code: "service_unavailable",
          message: "Upstream unavailable",
        },
      },
      { status: 503 },
    ),
  )
  config.delete("tscircuitHandle")

  process.env.TSCIRCUIT_TOKEN = "env-token"
  try {
    const whoami = await runCommand("tsci auth whoami")
    expect(whoami.exitCode).toBe(1)
    expect(whoami.stderr).toContain("Could not fetch account details:")
    expect(whoami.stdout).not.toContain("@(not set)")

    const login = await runCommand("tsci login")
    expect(login.stdout).toContain("Already logged in!")
    expect(login.stdout).not.toContain("@undefined")
  } finally {
    server.stop()
  }
}, 30_000)
