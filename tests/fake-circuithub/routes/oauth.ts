import { createHash } from "node:crypto"
import type { FakeGrant, FakeCircuithubContext } from "../db"

const json = (body: unknown, status = 200) => Response.json(body, { status })
const oauthError = (error: string, status = 400) => json({ error }, status)

const issueTokens = (grant: FakeGrant, { db }: FakeCircuithubContext) => {
  const { options } = db
  db.issued++
  const accessToken = `cha_test_${db.issued}`
  grant.accessTokens.set(
    accessToken,
    Date.now() + (options.accessTokenLifetimeSeconds ?? 3600) * 1000,
  )
  grant.refreshToken = `chr_test_${db.issued}`
  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: options.accessTokenLifetimeSeconds ?? 3600,
    refresh_token: grant.refreshToken,
    scope: grant.scope,
  }
}

export const authorizedScope = (
  authorization: string | null,
  { db }: FakeCircuithubContext,
) => {
  const { grants } = db
  const token = db.options.token ?? "test-circuithub-token"
  if (authorization === `Bearer ${token}`) return "read design issues"
  const accessToken = authorization?.replace(/^Bearer /, "") ?? ""
  const grant = grants.find((candidate) => {
    const expiresAt = candidate.accessTokens.get(accessToken)
    return (
      !candidate.revoked && expiresAt !== undefined && expiresAt > Date.now()
    )
  })
  return grant?.scope
}

export const handleOauth = async (req: Request, ctx: FakeCircuithubContext) => {
  const { db, baseUrl } = ctx
  const { codes, grants, oauthRequests, clientId } = db
  const { grantedScope } = db.options
  const url = new URL(req.url)
  const route = `${req.method} ${url.pathname}`
  const params: Record<string, string> =
    req.method === "GET"
      ? Object.fromEntries(url.searchParams)
      : req.headers.get("content-type")?.includes("json")
        ? await req.json()
        : Object.fromEntries(new URLSearchParams(await req.text()))
  oauthRequests.push({ method: req.method, path: url.pathname, params })
  switch (route) {
    case "GET /.well-known/oauth-authorization-server":
      return json({
        issuer: baseUrl,
        authorization_endpoint: `${baseUrl}/oauth/authorize`,
        token_endpoint: `${baseUrl}/oauth/token`,
        registration_endpoint: `${baseUrl}/oauth/register`,
        revocation_endpoint: `${baseUrl}/oauth/revoke`,
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
        scopes_supported: ["read", "design", "issues", "ordering", "billing"],
        authorization_response_iss_parameter_supported: true,
      })
    case "POST /oauth/register":
      return json({ client_id: clientId, ...params }, 201)
    case "GET /oauth/authorize": {
      // The user approves at once.
      const code = `code_${codes.size + 1}`
      codes.set(code, {
        challenge: params.code_challenge,
        redirectUri: params.redirect_uri,
        resource: params.resource,
        scope: grantedScope ?? params.scope,
      })
      const back = new URL(params.redirect_uri)
      back.search = new URLSearchParams({
        code,
        state: params.state,
        iss: baseUrl,
      }).toString()
      return Response.redirect(back.toString(), 302)
    }
    case "POST /oauth/token": {
      if (params.client_id !== clientId) return oauthError("invalid_client")
      if (params.grant_type === "authorization_code") {
        const pending = codes.get(params.code)
        codes.delete(params.code)
        const challenge = createHash("sha256")
          .update(params.code_verifier ?? "")
          .digest("base64url")
        if (
          !pending ||
          pending.challenge !== challenge ||
          pending.redirectUri !== params.redirect_uri ||
          pending.resource !== params.resource
        ) {
          return oauthError("invalid_grant")
        }
        const grant: FakeGrant = {
          clientId,
          scope: pending.scope,
          revoked: false,
          accessTokens: new Map(),
          refreshToken: "",
        }
        grants.push(grant)
        return json(issueTokens(grant, ctx))
      }
      if (params.grant_type === "refresh_token") {
        const presented = params.refresh_token
        const grant = grants.find(
          (candidate) =>
            candidate.refreshToken === presented ||
            candidate.previousRefreshToken?.token === presented,
        )
        if (!grant || grant.revoked) return oauthError("invalid_grant")
        if (grant.refreshToken !== presented) {
          // The one just replaced: once more within 30 s, then it ends
          // the sign-in, as a stolen token would be used.
          const previous = grant.previousRefreshToken!
          if (previous.reused || Date.now() - previous.replacedAt > 30_000) {
            grant.revoked = true
            return oauthError("invalid_grant")
          }
          previous.reused = true
        } else {
          grant.previousRefreshToken = {
            token: presented,
            replacedAt: Date.now(),
            reused: false,
          }
        }
        return json(issueTokens(grant, ctx))
      }
      return oauthError("unsupported_grant_type")
    }
    case "POST /oauth/revoke": {
      for (const grant of grants) {
        if (
          grant.refreshToken === params.token ||
          grant.accessTokens.has(params.token)
        ) {
          grant.revoked = true
        }
      }
      return new Response(null, { status: 200 })
    }
  }
  return undefined
}
