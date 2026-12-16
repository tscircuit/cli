import { offerPrice } from "./offer-price"

/**
 * A small client for CircuitHub's public REST API
 * (https://api.circuithub.com/docs). Only the calls `tsci quote create` needs.
 */

export interface CircuithubUploadUrl {
  fileId: string
  filename: string
  uploadUrl: string
  size: number
  expiresAt: string
}

export type CircuithubExportClassification =
  | { tag: "EAR99" | "not_export_controlled" | "ITAR" }
  | { tag: "ECCN"; contents: string }

export const parseCircuithubExportClassification = (
  value: string,
): CircuithubExportClassification => {
  const code = value.trim()
  if (code === "EAR99" || code === "not_export_controlled" || code === "ITAR")
    return { tag: code }
  if (/^[0-9][A-E][0-9]{3}(?:\.[A-Z0-9]+)*$/i.test(code))
    return { tag: "ECCN", contents: code.toUpperCase() }
  throw new Error(
    "Pass --export-classification EAR99, not_export_controlled, ITAR, or an ECCN such as 3A001.",
  )
}

export interface CircuithubRevisionCreated {
  projectId: number
  revisionId: number
}

export interface CircuithubUploadSession {
  sessionId: string
  uploadUrls: CircuithubUploadUrl[] | null
  imported: CircuithubRevisionCreated | null
  importRequirements: { assumptions: unknown[] }
}

export interface CircuithubSessionImported {
  project: CircuithubRevisionCreated
  statusUrl: string
  importQueued: boolean
  assumptions: unknown[]
}

export interface CircuithubProjectStatus {
  status: "importing" | "complete" | "failed" | (string & {})
  [key: string]: unknown
}

export interface CircuithubBoard {
  boardId?: number
  hasCamReport?: boolean
  messages?: { level: string; message: string }[]
  design?: {
    numLayers?: number | null
    widthMm?: number | null
    lengthMm?: number | null
    minTraceWidthMm?: number | null
    minPitchMm?: number | null
    minHoleSizeMm?: number | null
  }
  [key: string]: unknown
}

export interface CircuithubBomLine {
  id: number
  /** "resolved", "unresolved", "errored", or "not_fitted" (do-not-place). */
  status: string
  placements?: { ref: string; dnp?: boolean; side?: string }[]
  /** Older response shape; current responses list `placements`. */
  referenceDesignators?: string[]
  quantity?: number
  [key: string]: unknown
}

export const getBomLineRefs = (line: CircuithubBomLine): string[] =>
  line.placements?.map((placement) => placement.ref) ??
  line.referenceDesignators ??
  []

export interface CircuithubBom {
  revisionId: number
  bomLines: CircuithubBomLine[]
  summary?: {
    total: number
    resolved: number
    unresolved: number
    errored: number
    notFitted?: number
  }
}

export interface CircuithubLineItem {
  type: string
  amount: string
  [key: string]: unknown
}

export interface CircuithubOffer {
  id: number
  service: string
  type?: string
  fabricationCountry?: string
  assemblyLine?: string
  checkoutUrl?: string
  shipDate?: { earliest?: string; latest?: string }
  price: {
    lineItems: CircuithubLineItem[] | null
    discounts:
      | { type: string; amount?: string; [key: string]: unknown }[]
      | null
    excludes?: unknown[]
    manufacturingSubtotal?: string | null
    lineItemsTotal?: string | null
    subtotal?: string | null
    unitPrice?: string | null
    manufacturingTotal?: string | null
    manufacturingUnitPrice?: string | null
  }
}

export interface CircuithubQuote {
  id: number
  status: string
  type?: string | null
  quantity: number
  currency?: string
  orderable?: boolean
  expiresAt?: string
  projectId?: number
  revisionId?: number
  revisionNumber?: number
  offers: CircuithubOffer[]
  blockers?: { code: string; bomLineIds?: number[]; [key: string]: unknown }[]
  designFeedback?: {
    type: string
    summary?: string
    reasons?: string[]
    docsUrl?: string
    potential?: unknown
  }[]
}

export class CircuithubApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(message)
    this.name = "CircuithubApiError"
  }
}

/**
 * Answers the access token to send. `rejected` is a token the API has just
 * refused as expired or revoked: answer a renewed one instead.
 */
export type CircuithubTokenProvider = (options: {
  rejected?: string
}) => Promise<string>

export type CircuithubApiOptions = {
  apiUrl: string
  fetch?: typeof fetch
} & (
  | { token: string; getToken?: undefined }
  | { getToken: CircuithubTokenProvider; token?: undefined }
)

/** Whether a 401 says the access token expired or was revoked (RFC 6750 3.1). */
const isInvalidTokenResponse = (response: Response) =>
  response.status === 401 &&
  /invalid_token/.test(response.headers.get("WWW-Authenticate") ?? "")

export const createCircuithubApi = ({
  apiUrl,
  fetch: fetchFn = globalThis.fetch,
  ...auth
}: CircuithubApiOptions) => {
  const getToken: CircuithubTokenProvider =
    auth.getToken ?? (async () => auth.token as string)

  const call = async <T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> => {
    const send = (token: string) =>
      fetchFn(`${apiUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    const token = await getToken({})
    let response = await send(token)
    // A token can stop working before its expiry (the user disconnected the
    // app, or the clock is off): renew it once and try again.
    if (auth.getToken && isInvalidTokenResponse(response)) {
      await response.body?.cancel()
      response = await send(await getToken({ rejected: token }))
    }
    const text = await response.text()
    if (!response.ok) {
      let detail = text.slice(0, 500)
      try {
        const parsed = JSON.parse(text)
        detail =
          parsed?.error?.message ??
          parsed?.message ??
          parsed?.error ??
          JSON.stringify(parsed)
        if (typeof detail !== "string") detail = JSON.stringify(detail)
        if (parsed?.blockers) detail += ` ${JSON.stringify(parsed.blockers)}`
      } catch {}
      const hint =
        response.status === 401
          ? " CircuitHub refused the sign-in; run `tsci auth add-provider circuithub` to sign in again."
          : ""
      throw new CircuithubApiError(
        `CircuitHub ${method} ${path} failed with HTTP ${response.status}: ${detail}${hint}`,
        response.status,
        text,
      )
    }
    return (text ? JSON.parse(text) : null) as T
  }

  return {
    createUploadSession: ({
      workspace,
      files,
      exportClassification,
    }: {
      workspace: string
      files: { filename: string; size: number }[]
      exportClassification: CircuithubExportClassification
    }) =>
      call<CircuithubUploadSession>(
        "POST",
        `/upload-sessions?workspace=${encodeURIComponent(workspace)}`,
        { exportClassification, files },
      ),

    /** Session upload URLs need no headers or API bearer token. */
    uploadFile: async (upload: CircuithubUploadUrl, content: Uint8Array) => {
      const response = await fetchFn(upload.uploadUrl, {
        method: "PUT",
        body: content as BodyInit,
      })
      if (!response.ok) {
        throw new CircuithubApiError(
          `Uploading ${upload.filename} to CircuitHub failed with HTTP ${response.status}`,
          response.status,
          (await response.text()).slice(0, 500),
        )
      }
    },

    importUploadSession: (
      sessionId: string,
      target:
        | { tag: "NewProject"; contents: string }
        | { tag: "ExistingProject"; contents: number },
    ) =>
      call<CircuithubSessionImported>(
        "POST",
        `/upload-sessions/${encodeURIComponent(sessionId)}/import`,
        { target },
      ),

    getUploadSession: (sessionId: string) =>
      call<CircuithubUploadSession>(
        "GET",
        `/upload-sessions/${encodeURIComponent(sessionId)}`,
      ),

    getProject: (projectId: number) =>
      call<{ exportClassification: CircuithubExportClassification | null }>(
        "GET",
        `/projects/${projectId}`,
      ),

    getProjectStatus: (projectId: number) =>
      call<CircuithubProjectStatus>("GET", `/projects/${projectId}/status`),

    getBoard: (revisionId: number) =>
      call<CircuithubBoard>("GET", `/revisions/${revisionId}/board`),

    getBom: (projectId: number) =>
      call<CircuithubBom>("GET", `/projects/${projectId}/bom`),

    createQuote: async (revisionId: number, quantity: number) => {
      const quote = await call<CircuithubQuote>("POST", "/quotes", {
        revisionId,
        quantity,
      })
      for (const offer of quote.offers) offerPrice(offer.price)
      return quote
    },
  }
}

export type CircuithubApi = ReturnType<typeof createCircuithubApi>
