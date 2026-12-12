import { Resolver } from "node:dns/promises"
import { get } from "node:https"
import type { IncomingMessage } from "node:http"
import { isIP } from "node:net"
import { crc32 } from "node:zlib"
import ipaddr from "ipaddr.js"
import { type Entry, fromBufferPromise } from "yauzl"

const maxBytes = 16 * 1024 * 1024
const maxEntries = 512
const maxRedirects = 3

async function readLimited(stream: AsyncIterable<Buffer>) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of stream) {
    size += chunk.length
    if (size > maxBytes) throw new Error("IBIS model exceeds 16 MiB")
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export async function extractIbis(bytes: Buffer) {
  if (!bytes.subarray(0, 2).equals(Buffer.from("PK"))) return bytes
  // TI scem216c appends one 0xff after the 22-byte, comment-free ZIP footer.
  const footer = bytes.subarray(-23)
  const padded =
    footer.length === 23 &&
    footer.readUInt32LE(0) === 0x06054b50 &&
    footer.readUInt16LE(20) === 0 &&
    footer[22] === 0xff
  const zip = await fromBufferPromise(padded ? bytes.subarray(0, -1) : bytes, {
    strictFileNames: true,
  })
  try {
    if (zip.entryCount > maxEntries)
      throw new Error("Too many IBIS ZIP entries")
    let model: Entry | undefined
    for await (const entry of zip.eachEntry()) {
      if (!entry.fileName.toLowerCase().endsWith(".ibs")) continue
      if (model) throw new Error("Multiple .ibs files in ZIP. Supply one model")
      model = entry
    }
    if (!model) throw new Error("No .ibs file in ZIP")
    if (model.uncompressedSize > maxBytes)
      throw new Error("IBIS model exceeds 16 MiB")
    const data = await readLimited(await zip.openReadStreamPromise(model))
    if (crc32(data) !== model.crc32)
      throw new Error("Invalid IBIS ZIP checksum")
    return data
  } finally {
    zip.close()
  }
}

async function requestModel(url: URL, signal: AbortSignal) {
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    isIP(url.hostname) ||
    url.hostname.startsWith("[")
  ) {
    throw new Error("Expected a public HTTPS hostname for the IBIS model")
  }
  // Pin the checked address for this connection, including after every redirect.
  const resolver = new Resolver({ timeout: 3000, tries: 2 })
  const [address] = await resolver.resolve4(url.hostname)
  if (!address || ipaddr.parse(address).range() !== "unicast") {
    throw new Error("Expected a public IBIS model address")
  }
  signal.throwIfAborted()
  return new Promise<IncomingMessage>((resolve, reject) => {
    get(
      {
        hostname: address,
        servername: url.hostname,
        headers: { Host: url.hostname },
        path: url.pathname + url.search,
        agent: false,
        signal,
      },
      resolve,
    ).on("error", reject)
  })
}

export async function downloadIbis(source: string) {
  let url = new URL(source)
  const signal = AbortSignal.timeout(30_000)
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await requestModel(url, signal)
    const { statusCode, headers } = response
    try {
      if (
        headers.location &&
        [301, 302, 303, 307, 308].includes(statusCode ?? 0)
      ) {
        url = new URL(headers.location, url)
        continue
      }
      if (statusCode !== 200)
        throw new Error(`IBIS download failed (HTTP ${statusCode})`)
      if (Number(headers["content-length"]) > maxBytes)
        throw new Error("IBIS download exceeds 16 MiB")
      return extractIbis(await readLimited(response))
    } finally {
      response.destroy()
    }
  }
  throw new Error("Too many IBIS redirects")
}
