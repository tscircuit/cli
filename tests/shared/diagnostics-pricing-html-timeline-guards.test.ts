import { describe, expect, test } from "bun:test"
import { EventEmitter } from "node:events"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { estimateCircuithubPartPrice } from "lib/circuithub/estimate/circuithub-part-prices"
import { getRoutingHistoryTimeline } from "lib/shared/routing-history-timeline"
import { SolverDiagnostics } from "lib/shared/solver-diagnostics"
import { getStaticIndexHtmlFile } from "lib/site/getStaticIndexHtmlFile"

describe("SolverDiagnostics", () => {
  test("handles invalid Date instances and nullish event payloads without crashing", () => {
    const debugDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "tsci-solver-diag-guards-"),
    )
    const outputPath = path.join(debugDir, "solver-inputs.json")
    try {
      const rootCircuit = new EventEmitter()
      const diagnostics = new SolverDiagnostics({
        enabled: true,
        outputPath,
        entrypoint: "sample.circuit.tsx",
      })
      diagnostics.attachToRootCircuit(rootCircuit)

      rootCircuit.emit("solver:started", {
        solverName: "DateSolver",
        componentName: "<board# />",
        solverConstructorArgs: [{ createdAt: new Date("invalid") }],
      })
      rootCircuit.emit("solver:started", null)
      diagnostics.finalize()

      const artifact = JSON.parse(fs.readFileSync(outputPath, "utf8"))
      expect(artifact.solvers[0].constructor_args).toEqual([
        { createdAt: { value_type: "date", value: "Invalid Date" } },
      ])
      expect(artifact.solvers[1].solver_name).toBe("unknown_solver")
    } finally {
      fs.rmSync(debugDir, { recursive: true, force: true })
    }
  })
})

describe("estimateCircuithubPartPrice", () => {
  test("ignores inherited Object.prototype keys in reference price lookup", () => {
    const result = estimateCircuithubPartPrice({
      ref: "U1",
      ftype: "simple_chip",
      manufacturerPartNumber: "toString",
      side: "top",
      padCount: 8,
      widthMm: 5,
      heightMm: 5,
      throughHole: false,
    })

    expect(result.source).toBe("estimated")
    expect(typeof result.price).toBe("number")
    expect(Number.isFinite(result.price)).toBe(true)
  })
})

describe("getStaticIndexHtmlFile", () => {
  test("escapes U+2028 and U+2029 line terminators in jscdnBaseUrl", () => {
    const html = getStaticIndexHtmlFile({
      files: [],
      jscdnBaseUrl: "https://cdn.example/\u2028\u2029",
    })
    expect(html).not.toContain("\u2028")
    expect(html).not.toContain("\u2029")
    expect(html).toContain("\\u2028\\u2029")
  })
})

describe("getRoutingHistoryTimeline", () => {
  test("still emits at least one frame per build when fps is non-finite", () => {
    const timeline = getRoutingHistoryTimeline({
      buildTimesMs: [1000, 61000],
      fps: Number.NaN,
    })
    expect(timeline.frames.length).toBeGreaterThanOrEqual(2)
    expect(new Set(timeline.frames.map((f) => f.buildIndex))).toEqual(
      new Set([0, 1]),
    )
  })
})
