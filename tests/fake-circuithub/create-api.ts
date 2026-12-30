import type { FakeCircuithubContext } from "./db"
import { authorizedScope, handleOauth } from "./routes/oauth"
import { handleProjects } from "./routes/projects"
import { handleQuotes } from "./routes/quotes"
import { handleUploadSessions, handleUploads } from "./routes/upload-sessions"

export const createFakeCircuithubApi =
  (ctx: FakeCircuithubContext) =>
  async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    if (
      url.pathname.startsWith("/oauth/") ||
      url.pathname.startsWith("/.well-known/")
    ) {
      const response = await handleOauth(request, ctx)
      if (response) return response
    }
    const upload = await handleUploads(request, ctx)
    if (upload) return upload
    const text = request.method === "GET" ? "" : await request.text()
    const body = text ? JSON.parse(text) : null
    ctx.db.requests.push({
      method: request.method,
      path: `${url.pathname}${url.search}`,
      authorization: request.headers.get("authorization"),
      body,
    })
    const scope = authorizedScope(request.headers.get("authorization"), ctx)
    if (scope === undefined)
      return Response.json(
        { code: "INVALID_TOKEN", error: "Invalid token" },
        {
          status: 401,
          headers: { "WWW-Authenticate": 'Bearer error="invalid_token"' },
        },
      )
    if (request.method === "POST" && !scope.split(" ").includes("design"))
      return Response.json(
        {
          code: "INSUFFICIENT_SCOPE",
          error:
            "This connection may not change designs or request quotes. The user can change what it may do in CircuitHub, under Settings, Connected apps.",
        },
        { status: 403 },
      )
    const routeRequest = { request, url, body }
    return (
      handleUploadSessions(routeRequest, ctx) ??
      handleProjects(routeRequest, ctx) ??
      handleQuotes(routeRequest, ctx) ??
      Response.json(
        {
          code: "NOT_FOUND",
          error: `No route for ${request.method} ${url.pathname}`,
        },
        { status: 404 },
      )
    )
  }
