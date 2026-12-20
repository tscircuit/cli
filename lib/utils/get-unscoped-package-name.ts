// Gets the unscoped package name from the following formats:
// - @tsci/username.package-name
// - @author/package-name
export const getUnscopedPackageName = (packageName: string) => {
  if (packageName.startsWith("@tsci/")) {
    const rest = packageName.slice("@tsci/".length)
    const dotIndex = rest.indexOf(".")
    return dotIndex !== -1 ? rest.slice(dotIndex + 1) : rest
  }
  return packageName.split("/").pop()
}
