import getPort from "get-port"
import {
  createDatabase,
  type FakeCircuithubOptions,
} from "tests/fake-circuithub/db"
import { createFakeCircuithubApi } from "tests/fake-circuithub/create-api"
import { seed } from "tests/fake-circuithub/seed"

export type {
  FakeCircuithubRequest,
  FakeCircuithubOauthRequest,
} from "tests/fake-circuithub/db"

/** Serve the seeded fake through HTTP, with the same cleanup as other CLI fixtures. */
export const startFakeCircuithubServer = async (
  options: FakeCircuithubOptions = {},
) => {
  const port = await getPort()
  const baseUrl = `http://localhost:${port}`
  const db = createDatabase(options)
  const seeded = seed(db)
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port,
    fetch: createFakeCircuithubApi({ db, baseUrl }),
  })
  globalThis.deferredCleanupFns.push(async () => {
    for (const timer of db.timers) clearTimeout(timer)
    server.stop(true)
  })
  return {
    db,
    seeded,
    server,
    apiUrl: `${baseUrl}/v1`,
    loginUrl: baseUrl,
    env: {
      CIRCUITHUB_API_URL: `${baseUrl}/v1`,
      CIRCUITHUB_LOGIN_URL: baseUrl,
    },
    requests: db.requests,
    oauthRequests: db.oauthRequests,
    uploads: db.uploads,
    activeSignIns: () => db.grants.filter((grant) => !grant.revoked).length,
    expireAccessTokens: () => {
      for (const grant of db.grants) {
        for (const accessToken of grant.accessTokens.keys()) {
          grant.accessTokens.set(accessToken, 0)
        }
      }
    },
    refreshCount: () =>
      db.oauthRequests.filter(
        (request) => request.params.grant_type === "refresh_token",
      ).length,
    disconnectAll: () => {
      for (const grant of db.grants) grant.revoked = true
    },
  }
}
