import { expect, test } from "bun:test"
import { downloadIbis, extractIbis } from "cli/simulate/download-ibis"
import JSZip from "jszip"

const model = Buffer.from("[IBIS Ver] 4.2\n[End]\n")

test("read plain bytes and a single nested ZIP model, including TI padding", async () => {
  expect(await extractIbis(model)).toEqual(model)
  const zip = new JSZip()
  zip.file("notes.txt", "not a model")
  await expect(
    extractIbis(await zip.generateAsync({ type: "nodebuffer" })),
  ).rejects.toThrow("No .ibs")
  zip.file("vendor/model.IBS", model)
  const bytes = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  })
  expect(await extractIbis(bytes)).toEqual(model)
  expect(await extractIbis(Buffer.concat([bytes, Buffer.from([255])]))).toEqual(
    model,
  )
  zip.file("another.ibs", model)
  await expect(
    extractIbis(await zip.generateAsync({ type: "nodebuffer" })),
  ).rejects.toThrow("Multiple .ibs")
})

test("reject oversized decompressed models", async () => {
  const zip = new JSZip()
  zip.file("big.ibs", Buffer.alloc(16 * 1024 * 1024 + 1))
  const bytes = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  })
  await expect(extractIbis(bytes)).rejects.toThrow("exceeds 16 MiB")
})

test("reject unsafe URLs before opening connections", async () => {
  for (const url of [
    "http://example.com",
    "https://user@example.com",
    "https://127.0.0.1",
    "https://[::1]",
    "https://example.com:8443",
    "file:///model.ibs",
  ]) {
    await expect(downloadIbis(url)).rejects.toThrow("public HTTPS")
  }
})
