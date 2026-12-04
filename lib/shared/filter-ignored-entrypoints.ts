import path from "node:path"
import micromatch from "micromatch"

export const filterIgnoredEntrypoints = ({
  filePaths,
  projectDir,
  ignoreEntrypoints,
}: {
  filePaths: string[]
  projectDir: string
  ignoreEntrypoints?: string[]
}): string[] => {
  const patterns = (ignoreEntrypoints ?? [])
    .map((entry) =>
      entry
        .trim()
        .replace(/\\/g, "/")
        .replace(/^\.\/+/, "")
        .replace(/\/+$/, ""),
    )
    .filter(Boolean)

  if (patterns.length === 0) {
    return filePaths
  }

  const expandedGlobs = patterns.flatMap((pattern) =>
    /[*?[\]{}()!]/.test(pattern) ? [pattern] : [pattern, `${pattern}/**`],
  )

  return filePaths.filter((filePath) => {
    const relativePosixPath = path
      .relative(projectDir, path.resolve(projectDir, filePath))
      .replace(/\\/g, "/")

    if (relativePosixPath.startsWith("..")) {
      return true
    }

    return !micromatch.isMatch(relativePosixPath, expandedGlobs)
  })
}
