import type { KyInstance } from "ky"

export async function listDatasheetReferenceDesigns(
  chip_name: string,
  ky: KyInstance,
) {
  const { reference_designs } = await ky
    .get("datasheets/list_reference_designs", {
      searchParams: { chip_name },
    })
    .json<{
      reference_designs: { name: string; package_release_id: string }[]
    }>()
  return reference_designs
}
