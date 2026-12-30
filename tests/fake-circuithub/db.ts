import { randomUUID } from "node:crypto"

type ProjectId = number
type RevisionId = number
type UploadSessionId = string
type UploadFilename = string
type AuthorizationCode = string
type AccessToken = string
type UploadFileId = string
type QuoteId = number

export interface FakeCircuithubOptions {
  token?: string
  accessTokenLifetimeSeconds?: number
  grantedScope?: string
  uploadResponseShape?: "new" | "legacy" | "overlap"
  autoMeasureBoards?: boolean
}

export interface FakeCircuithubRequest {
  method: string
  path: string
  authorization: string | null
  body: any
}

export interface FakeCircuithubOauthRequest {
  method: string
  path: string
  params: Record<string, string>
}

export interface FakeGrant {
  clientId: string
  scope: string
  revoked: boolean
  accessTokens: Map<AccessToken, number>
  refreshToken: string
  previousRefreshToken?: { token: string; replacedAt: number; reused: boolean }
}

export type ExportClassification =
  | { tag: "EAR99" | "not_export_controlled" | "ITAR" }
  | { tag: "ECCN"; contents: string }

export interface FakeProject {
  id: ProjectId
  name: string
  workspace: string
  exportClassification: ExportClassification
  latestRevisionId?: RevisionId
}

export interface FakeRevision {
  projectId: ProjectId
  revisionId: RevisionId
  revisionNumber: number
  status: "complete" | "importing" | "failed"
  measured: boolean
  measurementScheduled?: boolean
}

export interface FakeUploadSession {
  sessionId: UploadSessionId
  workspace: { id: number; slug: string }
  exportClassification: ExportClassification
  imported: Pick<
    FakeRevision,
    "projectId" | "revisionId" | "revisionNumber"
  > | null
  processingReadyAt?: number
  importRequirements: { assumptions: unknown[]; confirmationsNeeded: string[] }
  uploadUrls: {
    fileId: string
    filename: string
    size: number
    uploadUrl: string
    expiresAt: string
  }[]
}

export class FakeCircuithubDatabase {
  readonly requests: FakeCircuithubRequest[] = []
  readonly oauthRequests: FakeCircuithubOauthRequest[] = []
  readonly uploads = new Map<UploadFilename, string>()
  readonly uploadedFiles = new Map<UploadFileId, string>()
  readonly projects = new Map<ProjectId, FakeProject>()
  readonly revisions = new Map<RevisionId, FakeRevision>()
  readonly uploadSessions = new Map<UploadSessionId, FakeUploadSession>()
  readonly quotes = new Map<QuoteId, unknown>()
  nextQuoteId = 3000
  readonly grants: FakeGrant[] = []
  readonly codes = new Map<
    AuthorizationCode,
    {
      challenge: string
      redirectUri: string
      resource: string
      scope: string
    }
  >()
  readonly timers = new Set<ReturnType<typeof setTimeout>>()
  readonly clientId = "tscircuit-cli-client"
  issued = 0
  processingDelayMs = 0
  confirmationsNeeded: string[] = []
  queueImports = true
  private nextProjectId = 9001
  private nextRevisionId = 77

  constructor(readonly options: FakeCircuithubOptions = {}) {}

  addProject(project: Omit<FakeProject, "id">) {
    const created = { ...project, id: this.nextProjectId++ }
    this.projects.set(created.id, created)
    return created
  }

  addRevision(projectId: ProjectId) {
    const project = this.projects.get(projectId)!
    const revision: FakeRevision = {
      projectId,
      revisionId: this.nextRevisionId++,
      revisionNumber:
        [...this.revisions.values()].filter(
          (revision) => revision.projectId === projectId,
        ).length + 1,
      status: this.queueImports ? "complete" : "importing",
      measured: false,
    }
    this.revisions.set(revision.revisionId, revision)
    project.latestRevisionId = revision.revisionId
    return revision
  }

  addUploadSession({
    workspace,
    exportClassification,
    files,
    baseUrl,
  }: {
    workspace: string
    exportClassification: ExportClassification
    files: { filename: string; size: number }[]
    baseUrl: string
  }) {
    const sessionId = randomUUID()
    const session: FakeUploadSession = {
      sessionId,
      workspace: { id: 5101, slug: workspace },
      exportClassification,
      imported: null,
      importRequirements: {
        assumptions: [],
        confirmationsNeeded: [...this.confirmationsNeeded],
      },
      uploadUrls: files.map((file) => ({
        ...file,
        fileId: randomUUID(),
        uploadUrl: `${baseUrl}/s3/${sessionId}/${encodeURIComponent(file.filename)}`,
        expiresAt: "2026-11-14T12:00:00Z",
      })),
    }
    this.uploadSessions.set(sessionId, session)
    return session
  }

  completeCamReport(revisionId: RevisionId) {
    this.revisions.get(revisionId)!.measured = true
  }
}

export const createDatabase = (options: FakeCircuithubOptions = {}) =>
  new FakeCircuithubDatabase(options)

export interface FakeCircuithubContext {
  db: FakeCircuithubDatabase
  baseUrl: string
}

export interface FakeApiRequest {
  request: Request
  url: URL
  body: Record<string, unknown> | null
}
