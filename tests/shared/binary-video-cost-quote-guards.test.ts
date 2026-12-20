import { describe, expect, test } from "bun:test"
import {
  CIRCUITHUB_ESTIMATE_CALIBRATION,
  estimateCircuithubQuote,
} from "lib/circuithub/estimate/estimate-circuithub-quote"
import { formatHardestConnections } from "lib/shared/compute-cost-summary"
import { resolveExplosionVideoOptions } from "lib/shared/explosion-video-options"
import { hasBinaryContent } from "lib/shared/has-binary-content"

describe("hasBinaryContent UTF-8 boundary guards", () => {
  test("does not falsely flag valid UTF-8 text when a multi-byte character straddles byte 8192", () => {
    // 8191 ASCII bytes + 2-byte UTF-8 'µ' (0xC2 0xB5) => byte 8191 is 0xC2, byte 8192 is 0xB5
    const validUtf8 = Buffer.from(`${"a".repeat(8191)}µF capacitor`, "utf-8")
    expect(hasBinaryContent(validUtf8)).toBe(false)

    // 4-byte emoji straddling 8192
    const validEmojiUtf8 = Buffer.from(`${"b".repeat(8190)}🚀launch`, "utf-8")
    expect(hasBinaryContent(validEmojiUtf8)).toBe(false)

    // Still detects actual invalid UTF-8 / null bytes as binary
    expect(hasBinaryContent(Buffer.from([0x61, 0xff, 0xfe, 0x62]))).toBe(true)
    expect(hasBinaryContent(Buffer.from([0x61, 0x00, 0x62]))).toBe(true)
  })
})

describe("resolveExplosionVideoOptions blank string guards", () => {
  test("rejects blank or whitespace-only numeric option strings instead of coercing them to 0", () => {
    expect(() => resolveExplosionVideoOptions({ holdDuration: "" })).toThrow(
      "--hold-duration",
    )
    expect(() => resolveExplosionVideoOptions({ holdDuration: "   " })).toThrow(
      "--hold-duration",
    )
  })
})

describe("formatHardestConnections guards", () => {
  const summary = {
    metric: "hypergraph_route_search_iterations" as const,
    measuredPairCount: 2,
    topPairs: [
      {
        connectionName: "net1",
        rootConnectionNames: ["net1"],
        pcbPortIds: ["p1", "p2"] as const,
        iterations: 50,
        labels: ["R1.pin1"],
      },
      {
        connectionName: "net2",
        rootConnectionNames: ["net2"],
        pcbPortIds: ["p3", "p4"] as const,
        iterations: 20,
        labels: [],
      },
    ],
  }

  test("returns empty string for non-positive or non-finite count and avoids formatting undefined endpoints", () => {
    expect(formatHardestConnections(summary, -1)).toBe("")
    expect(formatHardestConnections(summary, 0)).toBe("")
    expect(formatHardestConnections(summary, Number.NaN)).toBe("")
    expect(formatHardestConnections(summary, 2)).toBe(
      "R1.pin1 (50 iters), net2 (20 iters)",
    )
  })
})

describe("estimateCircuithubQuote guards", () => {
  const sampleInput = {
    board: { widthMm: 50, heightMm: 50, layers: 2 },
    parts: [
      {
        ref: "R1",
        ftype: "simple_resistor",
        package: "0402",
        value: "10k",
        widthMm: 1,
        heightMm: 0.5,
        padCount: 2,
        side: "top" as const,
        throughHole: false,
      },
    ],
  }

  test("rejects non-positive or non-finite quantity instead of producing Infinity/NaN perBoard", () => {
    expect(() =>
      estimateCircuithubQuote(sampleInput, { quantity: 0 }),
    ).toThrow()
    expect(() =>
      estimateCircuithubQuote(sampleInput, { quantity: -5 }),
    ).toThrow()
    expect(() =>
      estimateCircuithubQuote(sampleInput, { quantity: Number.NaN }),
    ).toThrow()
  })

  test("marks gridProto ineligible instead of crashing when US priority_express offer is unavailable", () => {
    const customCalibration = {
      ...CIRCUITHUB_ESTIMATE_CALIBRATION,
      boards: {
        ...CIRCUITHUB_ESTIMATE_CALIBRATION.boards,
        us: {
          ...CIRCUITHUB_ESTIMATE_CALIBRATION.boards.us,
          lotQuantity: 10,
          minLayersAboveLot: 4,
        },
      },
      gridProto: {
        ...CIRCUITHUB_ESTIMATE_CALIBRATION.gridProto,
        maxQuantity: 20,
      },
    }
    const estimate = estimateCircuithubQuote(sampleInput, {
      quantity: 15,
      calibration: customCalibration,
    })
    expect(estimate.gridProto.eligible).toBe(false)
    expect(estimate.gridProto.reasons.length).toBeGreaterThan(0)
  })
})
