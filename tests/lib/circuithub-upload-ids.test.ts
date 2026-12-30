import { expect, test } from "bun:test"
import { createCircuithubApi } from "lib/circuithub/circuithub-api"

const apiWith = (body: unknown) =>
  createCircuithubApi({
    apiUrl: "https://api.example/v1",
    token: "test-token",
    fetch: Object.assign(async () => Response.json(body), {
      preconnect: globalThis.fetch.preconnect,
    }),
  })

test("new upload IDs take precedence over legacy aliases", async () => {
  const session = await apiWith({
    id: "new-session",
    sessionId: "old-session",
    uploadUrls: null,
    imported: { projectId: 12, id: 24, revisionId: 99 },
    importRequirements: { assumptions: [] },
  }).getUploadSession("new-session")
  expect(session.sessionId).toBe("new-session")
  expect(session.imported).toEqual({ projectId: 12, revisionId: 24 })
  const imported = await apiWith({
    revision: { projectId: 12, id: 24 },
    project: { projectId: 90, revisionId: 99 },
    importQueued: false,
    assumptions: [],
  }).importUploadSession("new-session", {
    tag: "existing_project",
    contents: 12,
  })
  expect(imported.project).toEqual({ projectId: 12, revisionId: 24 })
  expect(imported.importQueued).toBe(false)
})

test.each([null, "", 0, undefined])(
  "rejects malformed or missing session ID %j",
  async (id) => {
    await expect(
      apiWith({
        id,
        ...(id === undefined ? {} : { sessionId: "legacy" }),
        imported: null,
      }).getUploadSession("session"),
    ).rejects.toThrow("invalid upload session")
  },
)

test.each([null, 0, -1, 1.5, "24", undefined])(
  "rejects malformed or missing canonical revision ID %j",
  async (id) => {
    const api = apiWith({
      revision: {
        projectId: 12,
        id,
        ...(id === undefined ? {} : { revisionId: 24 }),
      },
      project: { projectId: 12, revisionId: 24 },
      importQueued: true,
      assumptions: [],
    })
    await expect(
      api.importUploadSession("session", {
        tag: "existing_project",
        contents: 12,
      }),
    ).rejects.toThrow("invalid project revision")
  },
)

test.each(["NotExportControlled", "not_export_controlled"])(
  "uses the current export declaration when revising a %s project",
  async (tag) => {
    const project = await apiWith({ exportClassification: { tag } }).getProject(
      12,
    )
    expect(project.exportClassification).toEqual({
      tag: "not_export_controlled",
    })
  },
)

test.each(["awaiting_upload", "AwaitingUpload", "future_file_status"])(
  "accepts new-only session IDs with unconsumed file status %s",
  async (status) => {
    const session = await apiWith({
      id: "session-new",
      imported: null,
      uploadUrls: null,
      files: [{ id: "file-new", filename: "board.kicad_pcb", status }],
      importRequirements: { assumptions: [] },
    }).getUploadSession("session-new")
    expect(session.sessionId).toBe("session-new")
    expect(session.imported).toBeNull()
  },
)
