import path from "node:path"
import { getBoardFilePatterns, loadProjectConfigSync } from "lib/project-config"
import {
  type FindBoardFilesOptions,
  findBoardFilesAsync,
} from "./find-board-files-async"
import { findBoardFilesFromPatterns } from "./find-board-files-from-patterns"
import { DEFAULT_IGNORED_PATTERNS } from "./should-ignore-path"

export { findBoardFilesAsync }

/**
 * Locate all board files that match the configured include globs while
 * excluding any configured ignoreEntrypoints.
 */
export const findBoardFiles = ({
  projectDir = process.cwd(),
  ignore = DEFAULT_IGNORED_PATTERNS,
  filePaths = [],
}: FindBoardFilesOptions = {}): string[] => {
  const resolvedProjectDir = path.resolve(projectDir)
  const projectConfig = loadProjectConfigSync(resolvedProjectDir)
  const boardFilePatterns = getBoardFilePatterns(resolvedProjectDir)
  return findBoardFilesFromPatterns({
    boardFilePatterns,
    projectDir: resolvedProjectDir,
    ignore,
    ignoreEntrypoints: projectConfig?.ignoreEntrypoints,
    filePaths,
  })
}
