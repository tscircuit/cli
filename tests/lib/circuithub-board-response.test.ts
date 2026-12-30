import { expect, test } from "bun:test"
import type { CircuithubBoard } from "lib/circuithub/circuithub-api"
import { isBoardMeasured } from "lib/circuithub/create-circuithub-quote"
import { formatCircuithubQuoteResult } from "lib/circuithub/format-circuithub-quote"

// Measurement fields from GET /revisions/:revisionId/board in the API reference.
const measuredBoard: CircuithubBoard = {
  boardId: 7001,
  version: 12,
  hasCamReport: true,
  design: {
    numLayers: 4,
    widthMm: 50,
    lengthMm: 40,
    minTraceWidthMm: 0.15,
    minPitchMm: 0.5,
    minHoleSizeMm: 0.3,
  },
}

test("the current board response is recognised as measured", () => {
  expect(isBoardMeasured(measuredBoard)).toBe(true)
})

test("the quote summary displays the current API's board dimensions and measurements", () => {
  const output = formatCircuithubQuoteResult({
    projectName: "board",
    files: [],
    board: measuredBoard,
    camReady: true,
    quotes: [],
  })
  expect(output).toContain(
    "Board   50 × 40 mm, 4 layers, trace 0.15 mm, gap 0.5 mm, drill 0.3 mm",
  )
})

test("a CAM report with null measurements is still preliminary", () => {
  expect(
    isBoardMeasured({
      ...measuredBoard,
      design: {
        ...measuredBoard.design,
        minPitchMm: null,
        minHoleSizeMm: null,
      },
    }),
  ).toBe(false)
})

test("measurements without a CAM report are still preliminary", () => {
  expect(isBoardMeasured({ ...measuredBoard, hasCamReport: false })).toBe(false)
})
