import type { PackageFile } from "@tscircuit/fake-snippets/schema"
import type { KyInstance } from "ky"

export async function getPackageFileText(
  {
    package_release_id,
    file_path,
  }: Pick<PackageFile, "package_release_id" | "file_path">,
  ky: KyInstance,
) {
  const { package_file } = await ky
    .get("package_files/get", {
      searchParams: { package_release_id, file_path },
    })
    .json<{ package_file: PackageFile }>()
  if (typeof package_file.content_text !== "string")
    throw new Error(`${file_path} must contain text`)
  return package_file.content_text
}
