import type { Package, PackageFile } from "@tscircuit/fake-snippets/schema"
import type { KyInstance } from "ky"
import { getRegistryApiKy } from "lib/registry-api/get-ky"
import { getPackageFileText } from "lib/registry-api/get-package-file-text"
import { listDatasheetReferenceDesigns } from "lib/registry-api/list-datasheet-reference-designs"
import { readPackagePowerMetadata } from "./read-package-power-metadata"

type PackageName = string

async function getPackagePowerMetadata(
  { package_release_id }: Pick<PackageFile, "package_release_id">,
  ky: KyInstance,
) {
  try {
    const content_text = await getPackageFileText(
      { package_release_id, file_path: "dist/power-reference.json" },
      ky,
    )
    return readPackagePowerMetadata(content_text)
  } catch (error) {
    if (error instanceof Error && "status" in error && error.status === 404)
      return null
    throw error
  }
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
  const candidates = chip
    ? await listDatasheetReferenceDesigns(chip, ky)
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
  const errors: string[] = []
  const unique = [
    ...new Map<PackageName, (typeof candidates)[number]>(
      candidates.map((pkg) => [pkg.name, pkg]),
    ).values(),
  ]
  for (let offset = 0; offset < unique.length; offset += 4) {
    const batch = unique.slice(offset, offset + 4)
    const outcomes = await Promise.allSettled(
      batch.map(async (candidate) => {
        const metadata = await getPackagePowerMetadata(candidate, ky)
        if (!metadata) return null
        return {
          ...metadata,
          ...candidate,
        }
      }),
    )
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.status === "fulfilled") {
        if (outcome.value) discovered.push(outcome.value)
        continue
      }
      errors.push(
        `${batch[index]!.name}: ${
          outcome.reason instanceof Error
            ? outcome.reason.message
            : String(outcome.reason)
        }`,
      )
    }
  }
  return {
    references: discovered.sort((left, right) =>
      left.name.localeCompare(right.name),
    ),
    errors,
  }
}
