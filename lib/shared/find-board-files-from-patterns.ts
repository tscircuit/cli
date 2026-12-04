import fs from "node:fs"
import path from "node:path"
import { globbySync } from "globby"
import { filterIgnoredEntrypoints } from "./filter-ignored-entrypoints"

export const findBoardFilesFromPatterns = ({
  boardFilePatterns,
  projectDir,
  ignore,
  ignoreEntrypoints,
  filePaths,
}: {
  boardFilePatterns: string[]
  projectDir: string
  ignore: string[]
  ignoreEntrypoints?: string[]
  filePaths: string[]
}): string[] => {
  const relativeBoardFiles = globbySync(boardFilePatterns, {
    cwd: projectDir,
    ignore,
  })

  const absoluteBoardFiles = filterIgnoredEntrypoints({
    filePaths: relativeBoardFiles.map((f) => path.join(projectDir, f)),
    projectDir,
    ignoreEntrypoints,
  })

  const boardFileSet = new Set<string>()

  if (filePaths.length > 0) {
    for (const inputPath of filePaths) {
      if (/[*?[\]{}]/.test(inputPath)) {
        const matches = filterIgnoredEntrypoints({
          filePaths: globbySync(inputPath, {
            cwd: projectDir,
            ignore,
            absolute: true,
          }),
          projectDir,
          ignoreEntrypoints,
        })

        for (const match of matches) {
          boardFileSet.add(match)
        }
      } else {
        const targetPath = path.resolve(projectDir, inputPath)

        if (!fs.existsSync(targetPath)) {
          continue
        }

        const stat = fs.statSync(targetPath)
        if (stat.isDirectory()) {
          const resolvedDir = path.resolve(targetPath)
          const relDirToProject = path.relative(projectDir, resolvedDir)
          const isInsideProject =
            relDirToProject === "" ||
            (!relDirToProject.startsWith("..") &&
              !path.isAbsolute(relDirToProject))

          if (isInsideProject) {
            for (const boardFile of absoluteBoardFiles) {
              const relBoardToDir = path.relative(resolvedDir, boardFile)
              if (
                relBoardToDir === "" ||
                (!relBoardToDir.startsWith("..") &&
                  !path.isAbsolute(relBoardToDir))
              ) {
                boardFileSet.add(boardFile)
              }
            }
          } else {
            const externalMatches = filterIgnoredEntrypoints({
              filePaths: globbySync(boardFilePatterns, {
                cwd: resolvedDir,
                ignore,
              }).map((f) => path.join(resolvedDir, f)),
              projectDir,
              ignoreEntrypoints,
            })

            for (const match of externalMatches) {
              boardFileSet.add(match)
            }
          }
        } else {
          boardFileSet.add(targetPath)
        }
      }
    }
  } else {
    for (const boardFile of absoluteBoardFiles) {
      boardFileSet.add(boardFile)
    }
  }

  return Array.from(boardFileSet).sort((a, b) => a.localeCompare(b))
}
