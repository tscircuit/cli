import type { Package, PackageFile } from "@tscircuit/fake-snippets/schema"
import type { KyInstance } from "ky"
import { getRegistryApiKy } from "lib/registry-api/get-ky"
import { listDatasheetReferenceDesigns } from "lib/registry-api/list-datasheet-reference-designs"
import { readPackagePowerMetadata } from "./read-package-power-metadata"

type ChipName = string
type PackageName = string

async function readMetadata(
  { package_release_id }: Pick<PackageFile, "package_release_id">,
  ky: KyInstance,
) {
  const response = await ky
    .get("package_files/get", {
      searchParams: {
        package_release_id,
        file_path: "dist/power-reference.json",
      },
    })
    .json<{ package_file: PackageFile }>()
    .catch((error: unknown) => {
      if (error instanceof Error && "status" in error && error.status === 404)
        return null
      throw error
    })
  if (!response) return null
  const { package_file } = response
  if (typeof package_file.content_text !== "string")
    throw new Error("dist/power-reference.json must contain text")
  return readPackagePowerMetadata(package_file.content_text)
}

export async function discoverPowerReferences({
  query = "power reference",
  chip,
}: {
  query?: string
  chip?: string
}) {
  const ky = getRegistryApiKy().extend({
    signal: AbortSignal.timeout(30_000),
  })
  const listings = new Map<
    ChipName,
    ReturnType<typeof listDatasheetReferenceDesigns>
  >()
  if (chip) listings.set(chip, listDatasheetReferenceDesigns(chip, ky))
  const candidates = chip
    ? await listings.get(chip)!
    : (
        await ky
          .post("packages/search", { json: { query } })
          .json<{ packages: Package[] }>()
      ).packages
        .filter(
          (pkg) =>
            pkg.is_public &&
            !pkg.is_private &&
            !pkg.is_unlisted &&
            pkg.last_built_release_id,
        )
        .map((pkg) => ({
          name: pkg.name,
          package_release_id: pkg.last_built_release_id!,
        }))
  const discovered = []
  const errors = []
  const unique = [
    ...new Map<PackageName, (typeof candidates)[number]>(
      candidates.map((pkg) => [pkg.name, pkg]),
    ).values(),
  ]
  for (let offset = 0; offset < unique.length; offset += 4) {
    const batch = unique.slice(offset, offset + 4)
    const outcomes = await Promise.allSettled(
      batch.map(async (candidate) => {
        let metadata = await readMetadata(candidate, ky)
        if (!metadata) return null
        if (!listings.has(metadata.chip))
          listings.set(
            metadata.chip,
            listDatasheetReferenceDesigns(metadata.chip, ky),
          )
        const registered = (await listings.get(metadata.chip)!).find(
          (reference) => reference.name === candidate.name,
        )
        if (!registered) return null
        if (registered.package_release_id !== candidate.package_release_id)
          metadata = await readMetadata(
            { package_release_id: registered.package_release_id },
            ky,
          )
        if (!metadata) return null
        return {
          ...metadata,
          name: registered.name,
          package_release_id: registered.package_release_id,
        }
      }),
    )
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status === "fulfilled") {
        if (outcome.value) discovered.push(outcome.value)
        continue
      }
      errors.push({
        package_name: batch[index]!.name,
        package_release_id: batch[index]!.package_release_id,
        error_code: "reference_unavailable",
        message:
          outcome.reason instanceof Error
            ? outcome.reason.message
            : String(outcome.reason),
      })
    }
  }
  return {
    references: discovered.sort((left, right) =>
      left.name.localeCompare(right.name),
    ),
    errors,
  }
}
