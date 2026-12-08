import { existsSync } from "node:fs"
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { getRegistryApiKy } from "lib/registry-api/get-ky"
import { getReferenceCircuitFiles } from "./get-reference-circuit-files"
import type { matchPowerReferences } from "./match-power-references"

type OutputFilePath = string

export function assertNewOutputDirectory(outputDir: string) {
  if (existsSync(path.resolve(outputDir)))
    throw new Error(
      `Destination already exists: ${outputDir}. Choose another --output directory.`,
    )
}

export async function downloadReferenceCircuits({
  matches,
  outputDir,
}: {
  matches: ReturnType<typeof matchPowerReferences>
  outputDir: string
}) {
  const reference_circuits: Awaited<
    ReturnType<typeof getReferenceCircuitFiles>
  >["circuit"][] = []
  const errors: {
    reference_name: string
    error_code: string
    message: string
  }[] = []
  assertNewOutputDirectory(outputDir)
  if (!matches.length) return { reference_circuits, errors }
  const destination = path.resolve(outputDir)
  const ky = getRegistryApiKy().extend({ signal: AbortSignal.timeout(30_000) })
  const artifacts = new Map<OutputFilePath, string>()
  for (let offset = 0; offset < matches.length; offset += 4) {
    const batch = matches.slice(offset, offset + 4)
    const outcomes = await Promise.allSettled(
      batch.map((match) =>
        getReferenceCircuitFiles({ match, outputDir: destination }, ky),
      ),
    )
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status === "rejected") {
        errors.push({
          reference_name: batch[index]!.reference.name,
          error_code: "download_failed",
          message:
            outcome.reason instanceof Error
              ? outcome.reason.message
              : String(outcome.reason),
        })
        continue
      }
      for (const { file_path, content_text } of outcome.value.files) {
        if (
          artifacts.has(file_path) &&
          artifacts.get(file_path) !== content_text
        )
          throw new Error(`Conflicting published artifacts: ${file_path}`)
        artifacts.set(file_path, content_text)
      }
      reference_circuits.push(outcome.value.circuit)
    }
  }
  if (!reference_circuits.length) return { reference_circuits, errors }
  await mkdir(path.dirname(destination), { recursive: true })
  const stagingDir = await mkdtemp(
    path.join(path.dirname(destination), ".power-design-"),
  )
  try {
    for (const [file_path, content_text] of artifacts) {
      const stagedPath = path.resolve(stagingDir, file_path)
      if (!stagedPath.startsWith(`${stagingDir}${path.sep}`))
        throw new Error("Artifact path is outside the output directory")
      await mkdir(path.dirname(stagedPath), { recursive: true })
      await writeFile(stagedPath, content_text, { flag: "wx" })
    }
    assertNewOutputDirectory(outputDir)
    await rename(stagingDir, destination)
  } finally {
    await rm(stagingDir, { recursive: true, force: true })
  }
  return { reference_circuits, errors }
}
