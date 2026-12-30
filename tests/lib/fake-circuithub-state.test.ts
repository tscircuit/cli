import { expect, test } from "bun:test"
import { createCircuithubApi } from "lib/circuithub/circuithub-api"
import { startFakeCircuithubServer } from "tests/fixtures/start-fake-circuithub-server"

const setup = async () => {
  const fixture = await startFakeCircuithubServer()
  const api = createCircuithubApi({
    apiUrl: fixture.apiUrl,
    token: "test-circuithub-token",
  })
  return { ...fixture, api }
}

test("fake sessions keep same-named uploads separate and create distinct revisions", async () => {
  const { api, db, seeded } = await setup()
  const open = () =>
    api.createUploadSession({
      workspace: "acme",
      exportClassification: { tag: "EAR99" },
      files: [{ filename: "board.kicad_pcb", size: 3 }],
    })
  const first = await open()
  const second = await open()
  expect(first.sessionId).not.toBe(second.sessionId)
  await api.uploadFile(first.uploadUrls![0], new TextEncoder().encode("one"))
  const created = await api.importUploadSession(first.sessionId, {
    tag: "new_project",
    contents: "new-board",
  })
  expect(created.project.projectId).not.toBe(seeded.project.id)
  await expect(
    api.importUploadSession(second.sessionId, {
      tag: "existing_project",
      contents: created.project.projectId,
    }),
  ).rejects.toThrow("files_not_read")
  await api.uploadFile(second.uploadUrls![0], new TextEncoder().encode("two"))
  const revised = await api.importUploadSession(second.sessionId, {
    tag: "existing_project",
    contents: created.project.projectId,
  })
  expect(revised.project.revisionId).not.toBe(created.project.revisionId)
  expect(db.revisions.get(revised.project.revisionId)?.revisionNumber).toBe(2)
  expect(db.uploadedFiles.get(first.uploadUrls![0].id!)).toBe("one")
  expect(db.uploadedFiles.get(second.uploadUrls![0].id!)).toBe("two")
})

test("fake routes reject projects and revisions that are absent from the database", async () => {
  const { api } = await setup()
  await expect(api.getProject(99999)).rejects.toMatchObject({ status: 404 })
  await expect(api.getBoard(99999)).rejects.toMatchObject({ status: 404 })
  await expect(api.createQuote(99999, 5)).rejects.toMatchObject({ status: 404 })
})

test("reading a fake board does not complete its CAM report", async () => {
  const { api, db } = await setup()
  const session = await api.createUploadSession({
    workspace: "acme",
    exportClassification: { tag: "EAR99" },
    files: [{ filename: "board.kicad_pcb", size: 3 }],
  })
  await api.uploadFile(session.uploadUrls![0], new TextEncoder().encode("pcb"))
  const imported = await api.importUploadSession(session.sessionId, {
    tag: "new_project",
    contents: "pending-board",
  })
  const revisionId = imported.project.revisionId
  expect((await api.getBoard(revisionId)).design?.minPitchMm).toBeNull()
  expect((await api.getBoard(revisionId)).design?.minPitchMm).toBeNull()
  db.completeCamReport(revisionId)
  expect((await api.getBoard(revisionId)).design?.minPitchMm).toBe(0.15)
})
