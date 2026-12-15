import type { FakeApiRequest, FakeCircuithubContext } from "../db"

const notFound = () =>
  Response.json({ code: "NOT_FOUND", error: "Not found" }, { status: 404 })

export const handleProjects = (
  { request, url }: FakeApiRequest,
  { db }: FakeCircuithubContext,
) => {
  if (request.method !== "GET") return undefined
  const boardMatch = url.pathname.match(/^\/v1\/revisions\/(\d+)\/board$/)
  if (boardMatch) {
    const revision = db.revisions.get(Number(boardMatch[1]))
    if (!revision) return notFound()
    const measured = revision.measured
    if (
      !measured &&
      db.options.autoMeasureBoards &&
      !revision.measurementScheduled
    ) {
      revision.measurementScheduled = true
      const timer = setTimeout(() => {
        db.completeCamReport(revision.revisionId)
        db.timers.delete(timer)
      }, 0)
      db.timers.add(timer)
    }
    return Response.json({
      boardId: 1,
      version: measured ? 4 : 3,
      hasCamReport: true,
      messages: measured
        ? []
        : [
            {
              level: "Error",
              message: "Minimum trace gap cannot be less than 0.0899mm",
            },
          ],
      design: {
        widthMm: measured ? 20 : 20.1,
        lengthMm: measured ? 20 : 20.1,
        numLayers: 2,
        minTraceWidthMm: 0.15,
        minPitchMm: measured ? 0.15 : null,
        minHoleSizeMm: measured ? 0.3 : null,
      },
    })
  }
  const projectMatch = url.pathname.match(
    /^\/v1\/projects\/(\d+)(?:\/(status|bom))?$/,
  )
  if (!projectMatch) return undefined
  const project = db.projects.get(Number(projectMatch[1]))
  if (!project) return notFound()
  if (!projectMatch[2]) return Response.json(project)
  if (projectMatch[2] === "status")
    return Response.json({
      status: db.revisions.get(project.latestRevisionId!)?.status ?? "complete",
    })
  return Response.json({
    revisionId: project.latestRevisionId,
    summary: {
      total: 3,
      resolved: 1,
      unresolved: 1,
      errored: 0,
      notFitted: 1,
    },
    // Current response shape: references live in `placements`,
    // and do-not-place lines are `not_fitted`.
    bomLines: [
      {
        id: 501,
        status: "resolved",
        quantity: 2,
        placements: [
          { ref: "R1", dnp: false, side: "top" },
          { ref: "R2", dnp: false, side: "top" },
        ],
      },
      {
        id: 502,
        status: "unresolved",
        quantity: 1,
        placements: [{ ref: "C1", dnp: false, side: "top" }],
      },
      {
        id: 503,
        status: "not_fitted",
        quantity: 0,
        placements: [{ ref: "H1", dnp: true, side: "top" }],
      },
    ],
  })
}
