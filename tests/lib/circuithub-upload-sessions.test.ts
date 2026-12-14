import { afterEach, expect, test } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  type CreateCircuithubQuoteOptions,
  createCircuithubQuote,
} from "lib/circuithub/create-circuithub-quote"
import { board } from "tests/fixtures/circuithub-estimate-circuit-json"
import { startFakeCircuithubServer } from "tests/fixtures/start-fake-circuithub-server"

const savedEnv = { ...process.env }
afterEach(() => {
  process.env = { ...savedEnv }
})

const setup = async () => {
  const server = await startFakeCircuithubServer()
  const configDir = mkdtempSync(path.join(os.tmpdir(), "circuithub-upload-"))
  globalThis.deferredCleanupFns.push(async () => {
    rmSync(configDir, { recursive: true, force: true })
  })
  process.env.TSCIRCUIT_CONFIG_DIR = configDir
  process.env.CIRCUITHUB_TOKEN = "test-circuithub-token"
  process.env.CIRCUITHUB_API_URL = server.apiUrl
  const quote = (options: Partial<CreateCircuithubQuoteOptions> = {}) =>
    createCircuithubQuote({
      circuitJson: [board()],
      projectName: "board",
      workspace: "acme",
      exportClassification: "EAR99",
      quantities: [5],
      pollIntervalMs: 0,
      ...options,
    })
  return { server, quote }
}

test("revising a project uses its export classification and the session's ExistingProject target", async () => {
  const { server, quote } = await setup()
  const result = await quote({
    projectId: 9001,
    exportClassification: undefined,
  })

  expect(result).toMatchObject({ projectId: 9001, revisionId: 78 })
  expect(server.requests[0].path).toBe("/v1/projects/9001")
  expect(server.requests[1].body.exportClassification).toEqual({ tag: "EAR99" })
  expect(server.requests[2].body).toEqual({
    target: { tag: "ExistingProject", contents: 9001 },
  })
  expect(
    server.requests.find((request) => request.path === "/v1/quotes")?.body,
  ).toEqual({ revisionId: 78, quantity: 5 })
  for (const file of server.requests[1].body.files) {
    expect(
      new TextEncoder().encode(server.uploads.get(file.filename)).byteLength,
    ).toBe(file.size)
  }
})

test.each([
  ["EAR99", { tag: "EAR99" }],
  ["not_export_controlled", { tag: "not_export_controlled" }],
  ["3a001.a", { tag: "ECCN", contents: "3A001.A" }],
])(
  "session creation sends the tagged classification for %s and encodes the workspace",
  async (code, classification) => {
    const { server, quote } = await setup()
    await quote({
      exportClassification: code as string,
      workspace: "acme & co",
    })
    expect(server.requests[0]).toMatchObject({
      path: "/v1/upload-sessions?workspace=acme%20%26%20co",
      body: { exportClassification: classification },
    })
    expect(server.requests[0].body.workspace).toBeUndefined()
  },
)

test("uploads use the session URLs without the API token or legacy storage headers", async () => {
  const { quote } = await setup()
  let uploads = 0
  await quote({
    fetch: (async (input, init) => {
      if (init?.method === "PUT") {
        uploads++
        expect(new Headers(init.headers).get("Authorization")).toBeNull()
        expect(new Headers(init.headers).get("x-amz-acl")).toBeNull()
        expect(new Headers(init.headers).get("Content-Type")).toBeNull()
      }
      return fetch(input, init)
    }) as typeof fetch,
  })
  expect(uploads).toBe(3)
})

test("an Unfinished import is retried with the same session and target before quoting", async () => {
  const { server, quote } = await setup()
  const attempts: unknown[] = []
  await quote({
    fetch: (async (input, init) => {
      if (String(input).endsWith("/import")) {
        attempts.push({ url: String(input), body: init?.body })
        if (attempts.length === 1)
          return Response.json(
            {
              code: "IMPORT_BLOCKED",
              error: "Import blocked",
              message: "Import blocked",
              blockers: [{ tag: "Unfinished" }],
            },
            { status: 409 },
          )
      }
      return fetch(input, init)
    }) as typeof fetch,
  })
  expect(attempts).toHaveLength(2)
  expect(attempts[0]).toEqual(attempts[1])
  expect(
    server.requests.filter((request) =>
      request.path.startsWith("/v1/upload-sessions?"),
    ),
  ).toHaveLength(1)
  expect(server.requests.some((request) => request.path === "/v1/quotes")).toBe(
    true,
  )
})

test("an import needing confirmation reports its blockers and does not retry or quote", async () => {
  const { server, quote } = await setup()
  let attempts = 0
  await expect(
    quote({
      fetch: (async (input, init) => {
        if (String(input).endsWith("/import")) {
          attempts++
          return Response.json(
            {
              code: "IMPORT_BLOCKED",
              error: "Import blocked",
              message: "Import blocked",
              blockers: [
                { tag: "ConfirmationsMissing", contents: ["drill-file"] },
              ],
            },
            { status: 409 },
          )
        }
        return fetch(input, init)
      }) as typeof fetch,
    }),
  ).rejects.toThrow("ConfirmationsMissing")
  expect(attempts).toBe(1)
  expect(server.requests.some((request) => request.path === "/v1/quotes")).toBe(
    false,
  )
})

test("an import that could not be queued stops before status polling or quoting", async () => {
  const { server, quote } = await setup()
  await expect(
    quote({
      fetch: (async (input, init) => {
        const response = await fetch(input, init)
        if (String(input).endsWith("/import"))
          return Response.json(
            { ...(await response.json()), importQueued: false },
            { status: 201 },
          )
        return response
      }) as typeof fetch,
    }),
  ).rejects.toThrow("could not queue its import")
  expect(server.requests).toHaveLength(2)
})

test.each(["lost response", "server error"])(
  "a %s after import reads the session without importing twice",
  async (failure) => {
    const { server, quote } = await setup()
    let attempts = 0
    const result = await quote({
      fetch: (async (input, init) => {
        const response = await fetch(input, init)
        if (String(input).endsWith("/import")) {
          attempts++
          await response.body?.cancel()
          if (failure === "lost response")
            throw new TypeError("Connection closed")
          return Response.json(
            {
              code: "SERVICE_UNAVAILABLE",
              error: "Unavailable",
              message: "Unavailable",
            },
            { status: 503 },
          )
        }
        return response
      }) as typeof fetch,
    })
    expect(result).toMatchObject({ projectId: 9001, revisionId: 77 })
    expect(attempts).toBe(1)
    expect(server.requests[2]).toMatchObject({
      method: "GET",
      path: "/v1/upload-sessions/fb742764-89fd-4e2a-bf46-04ceb4efb0f8",
    })
  },
)

test("a missing upload URL fails before uploading or importing a partial design", async () => {
  const { server, quote } = await setup()
  await expect(
    quote({
      fetch: (async (input, init) => {
        const response = await fetch(input, init)
        if (String(input).includes("/upload-sessions?")) {
          const session = await response.json()
          return Response.json(
            { ...session, uploadUrls: session.uploadUrls.slice(1) },
            { status: 201 },
          )
        }
        return response
      }) as typeof fetch,
    }),
  ).rejects.toThrow("upload URL for every file")
  expect(server.uploads.size).toBe(0)
  expect(server.requests).toHaveLength(1)
})

test("dry runs create no upload session", async () => {
  const { server, quote } = await setup()
  const result = await quote({ dryRun: true })
  expect(result.files).toHaveLength(3)
  expect(server.requests).toHaveLength(0)
})
