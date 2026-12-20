import { describe, expect, test } from "bun:test"
import { getCheckShortLayers } from "cli/check/shorts/get-check-short-layers"
import { parseDirectLcscPartNumber } from "cli/import/parse-direct-lcsc-part-number"
import { isCircuitJsonFile } from "lib/shared/is-circuit-json-file"
import { resultToCsv } from "lib/shared/result-to-csv"
import { resultToTable } from "lib/shared/result-to-table"
import { serializeScriptValue } from "lib/site/serialize-script-value"
import type { ResultType } from "lib/types/eecircuit-engine"

describe("isCircuitJsonFile", () => {
  test("recognizes bare circuit.json filenames and trimmed paths", () => {
    expect(isCircuitJsonFile("circuit.json")).toBe(true)
    expect(isCircuitJsonFile("  CIRCUIT.JSON  ")).toBe(true)
    expect(isCircuitJsonFile("dist\\circuit.json")).toBe(true)
    expect(isCircuitJsonFile("board.circuit.json")).toBe(true)
    expect(isCircuitJsonFile("mycircuit.json")).toBe(false)
  })
})

describe("serializeScriptValue", () => {
  test("handles undefined without throwing and escapes closing angle brackets", () => {
    expect(serializeScriptValue(undefined)).toBe("undefined")
    const serialized = serializeScriptValue({ text: "</script>--><!--" })
    expect(serialized).not.toContain("<")
    expect(serialized).not.toContain(">")
    expect(JSON.parse(serialized)).toEqual({ text: "</script>--><!--" })
  })
})

describe("resultToCsv", () => {
  test("quotes headers with commas/quotes and handles missing complex points safely", () => {
    const realResult: ResultType = {
      header: "test",
      numVariables: 2,
      variableNames: ["time", "v(in,out)"],
      numPoints: 2,
      dataType: "real",
      data: [
        { name: "time", type: "time", values: [0, 1] },
        { name: "v(in,out)", type: "voltage", values: [3.3] },
      ],
    }
    expect(resultToCsv(realResult)).toBe('time,"v(in,out)"\n0,3.3\n1,')

    const complexResult: ResultType = {
      header: "ac",
      numVariables: 1,
      variableNames: ["v(a,b)"],
      numPoints: 2,
      dataType: "complex",
      data: [
        { name: "v(a,b)", type: "voltage", values: [{ real: 1, img: 2 }] },
      ],
    }
    expect(resultToCsv(complexResult)).toBe(
      '"v(a,b)_real","v(a,b)_img"\n1,2\n,',
    )
  })
})

describe("resultToTable", () => {
  test("does not crash when data values are shorter than numPoints", () => {
    const realResult: ResultType = {
      header: "test",
      numVariables: 1,
      variableNames: ["v(out)"],
      numPoints: 2,
      dataType: "real",
      data: [{ name: "v(out)", type: "voltage", values: [1.5] }],
    }
    const realTable = resultToTable(realResult)
    expect(realTable).toContain("1.500000e+0")

    const complexResult: ResultType = {
      header: "ac",
      numVariables: 1,
      variableNames: ["v(out)"],
      numPoints: 2,
      dataType: "complex",
      data: [
        { name: "v(out)", type: "voltage", values: [{ real: 1, img: -2 }] },
      ],
    }
    const complexTable = resultToTable(complexResult)
    expect(complexTable).toContain("1.000000e+0")
    expect(complexTable).toContain("-2.000000e+0")
  })
})

describe("getCheckShortLayers", () => {
  test("defaults to 2 layers when pcb_board.num_layers is omitted or invalid", () => {
    const boardWithoutLayers = [{ type: "pcb_board" }] as any
    expect(
      getCheckShortLayers({
        circuitJson: boardWithoutLayers,
        layerOption: "all",
      }),
    ).toEqual(["top", "bottom"])

    expect(() =>
      getCheckShortLayers({
        circuitJson: boardWithoutLayers,
        layerOption: "inner1",
      }),
    ).toThrow("on this 2-layer board")

    const boardWithInvalidLayers = [
      { type: "pcb_board", num_layers: Number.NaN },
    ] as any
    expect(
      getCheckShortLayers({
        circuitJson: boardWithInvalidLayers,
        layerOption: "all",
      }),
    ).toEqual(["top", "bottom"])
  })
})

describe("parseDirectLcscPartNumber", () => {
  test("rejects zero-only LCSC numbers while keeping valid IDs", () => {
    expect(parseDirectLcscPartNumber("0")).toBeNull()
    expect(parseDirectLcscPartNumber("C0")).toBeNull()
    expect(parseDirectLcscPartNumber("c0000")).toBeNull()
    expect(parseDirectLcscPartNumber("14877")).toBe("C14877")
    expect(parseDirectLcscPartNumber("c14877")).toBe("C14877")
  })
})
