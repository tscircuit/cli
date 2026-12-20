// Gets the author from the following formats:
// - @tsci/username.package-name
// - @author/package-name
// - username/package-name
// Returns empty string if no author is present (e.g., just "package-name")
export const getPackageAuthor = (packageName: string) => {
  const trimmed = packageName.trim()
  if (trimmed.startsWith("@tsci/")) {
    const slug = trimmed.slice("@tsci/".length)
    return slug ? slug.split(".")[0] : ""
  }
  // Check if there's a slash (indicating author/package format)
  if (trimmed.includes("/")) {
    return trimmed.split("/")[0].replace(/^@/, "")
  }
  // No author present, return empty string
  return ""
}
