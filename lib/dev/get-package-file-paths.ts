import * as path from "node:path"
import { globbySync } from "globby"
import {
  DEFAULT_IGNORED_PATTERNS,
  normalizeIgnorePatterns,
} from "lib/shared/should-ignore-path"

export const getPackageFilePaths = (
  projectDir: string,
  ignored: string[] = [],
) => {
  const ignorePatterns = [
    ...DEFAULT_IGNORED_PATTERNS,
    ...normalizeIgnorePatterns(ignored),
  ]
  const fileNames = globbySync("**", {
    cwd: projectDir,
    ignore: ignorePatterns,
    expandDirectories: false,
  })
  fileNames.sort()

  return fileNames
    .map((fileName) => path.join(projectDir, fileName))
    .filter((filePath) => path.resolve(filePath) !== process.execPath)
}
