import { describe, expect, test } from "bun:test"
import { convertModelUrlsToFileUrls } from "cli/build/convert-model-urls-to-file-urls"
import { resolveImageFormatSelection } from "cli/build/image-format-selection"
import {
  getPartsEngineBaseUrl,
  getPartsEngineBaseUrls,
} from "lib/shared/parts-engine-base-urls"
import { getPackageAuthor } from "lib/utils/get-package-author"

describe("parts-engine-base-urls", () => {
  test("ignores blank environment overrides and trims whitespace and trailing slashes", () => {
    const prev = process.env.TSCIRCUIT_JLCSEARCH_BASE_URL
    try {
      process.env.TSCIRCUIT_JLCSEARCH_BASE_URL = "   "
      expect(
        getPartsEngineBaseUrl("jlcsearch", "https://jlcsearch.tscircuit.com/"),
      ).toBe("https://jlcsearch.tscircuit.com")
      expect(
        getPartsEngineBaseUrls().TSCIRCUIT_JLCSEARCH_BASE_URL,
      ).toBeUndefined()

      process.env.TSCIRCUIT_JLCSEARCH_BASE_URL =
        "  https://custom.example.com///  "
      expect(
        getPartsEngineBaseUrl("jlcsearch", "https://jlcsearch.tscircuit.com"),
      ).toBe("https://custom.example.com")
      expect(getPartsEngineBaseUrls().TSCIRCUIT_JLCSEARCH_BASE_URL).toBe(
        "https://custom.example.com",
      )
    } finally {
      if (prev === undefined) {
        Reflect.deleteProperty(process.env, "TSCIRCUIT_JLCSEARCH_BASE_URL")
      } else {
        process.env.TSCIRCUIT_JLCSEARCH_BASE_URL = prev
      }
    }
  })
})

describe("getPackageAuthor", () => {
  test("trims whitespace and handles malformed @tsci/ or leading-slash names", () => {
    expect(getPackageAuthor("  @tsci/seveibar.my-pkg  ")).toBe("seveibar")
    expect(getPackageAuthor("  @author/my-pkg  ")).toBe("author")
    expect(getPackageAuthor("@tsci/")).toBe("")
    expect(getPackageAuthor("/my-pkg")).toBe("")
  })
})

describe("resolveImageFormatSelection", () => {
  test("clears schematicPngs under --pcb-only and pcbPngs under --schematic-only", () => {
    const pcbOnly = resolveImageFormatSelection({
      pcbOnly: true,
      pcbPng: true,
      schematicPng: true,
    })
    expect(pcbOnly.selection.pcbPngs).toBe(true)
    expect(pcbOnly.selection.schematicPngs).toBe(false)

    const schematicOnly = resolveImageFormatSelection({
      schematicOnly: true,
      pcbPng: true,
      schematicPng: true,
    })
    expect(schematicOnly.selection.schematicPngs).toBe(true)
    expect(schematicOnly.selection.pcbPngs).toBe(false)
  })
})

describe("convertModelUrlsToFileUrls", () => {
  test("does not rewrite protocol-relative or data/blob URLs into file:// URLs", () => {
    const result = convertModelUrlsToFileUrls([
      {
        type: "cad_component",
        model_glb_url: "//cdn.example.com/models/part.glb",
        model_stl_url: "data:model/stl;base64,AAAA",
        model_obj_url: "blob:https://example.com/1234",
      },
    ])

    expect(result[0].model_glb_url).toBe("//cdn.example.com/models/part.glb")
    expect(result[0].model_stl_url).toBe("data:model/stl;base64,AAAA")
    expect(result[0].model_obj_url).toBe("blob:https://example.com/1234")
  })
})
