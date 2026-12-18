import { expect, test } from "bun:test"
import { getCliConfig } from "lib/cli-config"
import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

const CLI_ENTRY = path.resolve(import.meta.dir, "../../../cli/main.ts")

const runCli = async (
  args: string[],
  cwd: string,
  env: Record<string, string>,
) => {
  const proc = Bun.spawn([process.execPath, CLI_ENTRY, ...args], {
    cwd,
    env: {
      ...process.env,
      TSCI_TEST_MODE: "true",
      TSCI_SKIP_SKILL_SETUP: "true",
      FORCE_COLOR: "0",
      NODE_ENV: "test",
      ...env,
    },
    stdout: "pipe",
    stderr: "pipe",
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  return { stdout, stderr, exitCode }
}

test("auth whoami exits nonzero and reports error when account lookup fails", async () => {
  const tmpDir = mkdtempSync(path.join(tmpdir(), "tsci-whoami-error-"))
  const configDir = path.join(tmpDir, ".config")
  const server = Bun.serve({
    port: 0,
    fetch: () =>
      Response.json(
        {
          error: {
            error_code: "service_unavailable",
            message: "Simulated outage",
          },
        },
        { status: 503 },
      ),
  })

  try {
    const config = getCliConfig({ configDir })
    config.set("registryApiUrl", server.url.toString())

    const { stdout, stderr, exitCode } = await runCli(
      ["auth", "whoami"],
      tmpDir,
      {
        TSCIRCUIT_CONFIG_DIR: configDir,
        TSCIRCUIT_TOKEN: "placeholder-token",
      },
    )

    expect(exitCode).toBe(1)
    expect(stderr).toContain("Failed to fetch account details:")
    expect(stderr).toContain("503")
    expect(stdout).not.toContain("@(not set)")
  } finally {
    server.stop()
    rmSync(tmpDir, { recursive: true, force: true })
  }
}, 20_000)

test("login exits nonzero instead of printing @undefined when account lookup fails", async () => {
  const tmpDir = mkdtempSync(path.join(tmpdir(), "tsci-login-error-"))
  const configDir = path.join(tmpDir, ".config")
  const server = Bun.serve({
    port: 0,
    fetch: () =>
      Response.json(
        {
          error: {
            error_code: "service_unavailable",
            message: "Simulated outage",
          },
        },
        { status: 503 },
      ),
  })

  try {
    const config = getCliConfig({ configDir })
    config.set("registryApiUrl", server.url.toString())

    const { stdout, stderr, exitCode } = await runCli(["login"], tmpDir, {
      TSCIRCUIT_CONFIG_DIR: configDir,
      TSCIRCUIT_TOKEN: "placeholder-token",
    })

    expect(exitCode).toBe(1)
    expect(stderr).toContain("Failed to verify existing login session:")
    expect(stderr).toContain("503")
    expect(stdout).not.toContain("@undefined")
  } finally {
    server.stop()
    rmSync(tmpDir, { recursive: true, force: true })
  }
}, 20_000)

test("init still succeeds when optional author account lookup fails", async () => {
  const tmpDir = mkdtempSync(path.join(tmpdir(), "tsci-init-error-"))
  const configDir = path.join(tmpDir, ".config")
  const projectDir = path.join(tmpDir, "my-board")
  const server = Bun.serve({
    port: 0,
    fetch: () =>
      Response.json(
        {
          error: {
            error_code: "service_unavailable",
            message: "Simulated outage",
          },
        },
        { status: 503 },
      ),
  })

  try {
    const config = getCliConfig({ configDir })
    config.set("registryApiUrl", server.url.toString())

    const { exitCode } = await runCli(
      ["init", projectDir, "--yes", "--no-install"],
      tmpDir,
      {
        TSCIRCUIT_CONFIG_DIR: configDir,
        TSCIRCUIT_TOKEN: "placeholder-token",
      },
    )

    expect(exitCode).toBe(0)
    expect(existsSync(path.join(projectDir, "package.json"))).toBe(true)
    expect(existsSync(path.join(projectDir, "index.circuit.tsx"))).toBe(true)
  } finally {
    server.stop()
    rmSync(tmpDir, { recursive: true, force: true })
  }
}, 20_000)
