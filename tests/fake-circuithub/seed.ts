import type { FakeCircuithubDatabase } from "./db"

/** An existing measured project for refresh, revision, and authentication tests. */
export const seed = (db: FakeCircuithubDatabase) => {
  const project = db.addProject({
    name: "existing-board",
    workspace: "acme",
    exportClassification: { tag: "EAR99" },
  })
  const revision = db.addRevision(project.id)
  db.completeCamReport(revision.revisionId)
  return { project, revision }
}
