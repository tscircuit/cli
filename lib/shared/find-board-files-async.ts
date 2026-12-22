import path from "node:path"
import {
  DEFAULT_BOARD_FILE_PATTERNS,
  loadRuntimeProjectConfig,
} from "lib/project-config"
import { findBoardFilesFromPatterns } from "./find-board-files-from-patterns"
import { DEFAULT_IGNORED_PATTERNS } from "./should-ignore-path"

export type FindBoardFilesOptions = {
  projectDir?: string
  ignore?: string[]
  filePaths?: string[]
}

export const findBoardFilesAsync = async ({
  projectDir = process.cwd(),
  ignore = DEFAULT_IGNORED_PATTERNS,
  filePaths = [],
}: FindBoardFilesOptions = {}): Promise<string[]> => {
  const resolvedProjectDir = path.resolve(projectDir)
  const projectConfig = await loadRuntimeProjectConfig(resolvedProjectDir)
  const boardFilePatterns =
    projectConfig?.includeBoardFiles?.filter((pattern) => pattern.trim()) ?? []
  return findBoardFilesFromPatterns({
    boardFilePatterns:
      boardFilePatterns.length > 0
        ? boardFilePatterns
        : DEFAULT_BOARD_FILE_PATTERNS,
    projectDir: resolvedProjectDir,
    ignore,
    ignoreEntrypoints: projectConfig?.ignoreEntrypoints,
    filePaths,
  })
}
