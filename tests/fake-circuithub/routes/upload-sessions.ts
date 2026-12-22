import type {
  ExportClassification,
  FakeApiRequest,
  FakeCircuithubContext,
  FakeUploadSession,
} from "../db"

const refuse = ({
  code,
  status,
  ...details
}: {
  code: string
  status: number
  [field: string]: unknown
}) =>
  Response.json({ code, error: code, message: code, ...details }, { status })

export const handleUploadSessions = (
  { request, url, body }: FakeApiRequest,
  { db, baseUrl }: FakeCircuithubContext,
) => {
  const shape = db.options.uploadResponseShape ?? "new"
  const revisionResponse = (
    revision: NonNullable<FakeUploadSession["imported"]>,
  ) => {
    const { revisionId, ...rest } = revision
    return {
      ...rest,
      ...(shape !== "legacy" ? { id: revisionId } : {}),
      ...(shape !== "new" ? { revisionId } : {}),
    }
  }
  const sessionResponse = (session: FakeUploadSession) => {
    const { sessionId, imported, uploadUrls, ...rest } = session
    return {
      ...rest,
      ...(shape !== "legacy" ? { id: sessionId } : {}),
      ...(shape !== "new" ? { sessionId } : {}),
      imported: imported ? revisionResponse(imported) : null,
      uploadUrls: uploadUrls.map(({ fileId, ...upload }) => ({
        ...upload,
        ...(shape !== "legacy" ? { id: fileId } : {}),
        ...(shape !== "new" ? { fileId } : {}),
      })),
    }
  }
  const tag = (current: string, legacy: string) =>
    shape === "legacy" ? legacy : current
  if (request.method === "POST" && url.pathname === "/v1/upload-sessions") {
    const workspace = url.searchParams.get("workspace")
    const classification = body?.exportClassification as
      | ExportClassification
      | undefined
    if (
      !body ||
      !workspace ||
      body?.workspace !== undefined ||
      !classification?.tag ||
      !Array.isArray(body.files)
    )
      return refuse({ code: "VALIDATION_ERROR", status: 400 })
    const session = db.addUploadSession({
      workspace,
      exportClassification: classification,
      files: body.files as { filename: string; size: number }[],
      baseUrl,
    })
    return Response.json(sessionResponse(session), { status: 201 })
  }
  const match = url.pathname.match(
    /^\/v1\/upload-sessions\/([^/]+)(\/import)?$/,
  )
  if (!match) return undefined
  const session = db.uploadSessions.get(match[1])
  if (!session) return refuse({ code: "NOT_FOUND", status: 404 })
  if (request.method === "GET" && !match[2])
    return Response.json({ ...sessionResponse(session), uploadUrls: null })
  if (request.method !== "POST" || !match[2]) return undefined
  if (session.imported)
    return refuse({
      code: "SESSION_ALREADY_IMPORTED",
      status: 409,
      imported: revisionResponse(session.imported),
    })
  session.processingReadyAt ??= Date.now() + db.processingDelayMs
  if (Date.now() < session.processingReadyAt)
    return refuse({
      code: "IMPORT_BLOCKED",
      status: 409,
      blockers: [{ tag: tag("unfinished", "Unfinished") }],
    })
  if (session.uploadUrls.some((file) => !db.uploadedFiles.has(file.fileId)))
    return refuse({
      code: "IMPORT_BLOCKED",
      status: 409,
      blockers: [{ tag: tag("files_not_read", "FilesNotRead") }],
    })
  if (session.importRequirements.confirmationsNeeded.length)
    return refuse({
      code: "IMPORT_BLOCKED",
      status: 409,
      blockers: [
        {
          tag: tag("confirmations_missing", "ConfirmationsMissing"),
          contents: session.importRequirements.confirmationsNeeded.map(
            (fileId) => ({
              ...(shape === "legacy" ? { uuid: fileId } : { fileId }),
              filename: "drill.drl",
            }),
          ),
        },
      ],
    })
  const target = body?.target as
    | { tag: string; contents: string | number }
    | undefined
  if (!target) return refuse({ code: "VALIDATION_ERROR", status: 400 })
  const project =
    target.tag === "existing_project" ||
    (shape !== "new" && target.tag === "ExistingProject")
      ? db.projects.get(Number(target.contents))
      : target.tag === "new_project" ||
          (shape !== "new" && target.tag === "NewProject")
        ? db.addProject({
            name: String(target.contents),
            workspace: session.workspace.slug,
            exportClassification: session.exportClassification,
          })
        : undefined
  if (!project || project.workspace !== session.workspace.slug)
    return refuse({ code: "NOT_FOUND", status: 404 })
  if (
    JSON.stringify(project.exportClassification) !==
    JSON.stringify(session.exportClassification)
  )
    return refuse({
      code: "IMPORT_BLOCKED",
      status: 409,
      blockers: [
        {
          tag: tag(
            "export_classification_mismatch",
            "ExportClassificationMismatch",
          ),
        },
      ],
    })
  const revision = db.addRevision(project.id)
  session.imported = {
    projectId: revision.projectId,
    revisionId: revision.revisionId,
    revisionNumber: revision.revisionNumber,
  }
  return Response.json(
    {
      ...(shape !== "legacy"
        ? { revision: revisionResponse(session.imported) }
        : {}),
      ...(shape !== "new" ? { project: session.imported } : {}),
      statusUrl: `/v1/projects/${project.id}/status`,
      importQueued: db.queueImports,
      assumptions: session.importRequirements.assumptions,
    },
    { status: 201 },
  )
}

export const handleUploads = async (
  request: Request,
  { db }: FakeCircuithubContext,
) => {
  const match = new URL(request.url).pathname.match(/^\/s3\/([^/]+)\/([^/]+)$/)
  if (!match) return undefined
  const session = db.uploadSessions.get(match[1])
  const filename = decodeURIComponent(match[2])
  const file = session?.uploadUrls.find((file) => file.filename === filename)
  if (!file) return refuse({ code: "NOT_FOUND", status: 404 })
  if (request.method !== "PUT")
    return refuse({ code: "METHOD_NOT_ALLOWED", status: 405 })
  const content = await request.text()
  if (new TextEncoder().encode(content).byteLength !== file.size)
    return refuse({ code: "INVALID_UPLOAD_SIZE", status: 400 })
  db.uploads.set(filename, content)
  db.uploadedFiles.set(file.fileId, content)
  return new Response(null, { status: 200 })
}
