import * as fs from "node:fs"
import * as path from "node:path"
import { loadRuntimeProjectConfig } from "lib/project-config"
import kleur from "kleur"

type EntrypointOptions = {
  filePath?: string
  projectDir?: string
  onSuccess?: (message: string) => void
  onError?: (message: string) => void
  onWarning?: (message: string) => void
}

const ALLOWED_ENTRYPOINT_NAMES = Object.freeze([
  "index.tsx",
  "index.ts",
  "index.circuit.tsx",
  "main.tsx",
  "main.circuit.tsx",
])

const MAX_SEARCH_DEPTH = 3
const MAX_RESULTS = 100

const isWithinProjectDir = (
  targetPath: string,
  projectDir: string,
): boolean => {
  const resolvedTarget = path.resolve(targetPath)
  const resolvedProject = path.resolve(projectDir)
  const relative = path.relative(resolvedProject, resolvedTarget)
  return (
    relative === "" ||
    (relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative))
  )
}

const isExistingFile = (filePath: string): boolean => {
  try {
    return fs.statSync(filePath).isFile()
  } catch {
    return false
  }
}

const findEntrypointsRecursively = (
  dir: string,
  projectDir: string,
  maxDepth: number = MAX_SEARCH_DEPTH,
  fileNames: readonly string[] = ALLOWED_ENTRYPOINT_NAMES,
): string[] => {
  if (maxDepth <= 0 || !isWithinProjectDir(dir, projectDir)) {
    return []
  }

  const results: string[] = []

  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true })

    for (const entry of entries) {
      if (results.length >= MAX_RESULTS) break

      if (entry.isFile() && fileNames.includes(entry.name)) {
        const filePath = path.resolve(dir, entry.name)
        if (isWithinProjectDir(filePath, projectDir)) {
          results.push(filePath)
        }
      }
    }

    for (const entry of entries) {
      if (results.length >= MAX_RESULTS) break

      if (
        entry.isDirectory() &&
        !entry.name.startsWith(".") &&
        entry.name !== "node_modules"
      ) {
        const subdirPath = path.resolve(dir, entry.name)
        if (isWithinProjectDir(subdirPath, projectDir)) {
          results.push(
            ...findEntrypointsRecursively(
              subdirPath,
              projectDir,
              maxDepth - 1,
              fileNames,
            ),
          )
        }
      }
    }
  } catch {
    return []
  }

  return results
}

const validateProjectDir = (projectDir: string): string => {
  const resolvedDir = path.resolve(projectDir)
  if (!fs.existsSync(resolvedDir)) {
    throw new Error(`Project directory does not exist: ${projectDir}`)
  }
  return resolvedDir
}

const validateFilePath = (
  filePath: string,
  projectDir: string,
): string | null => {
  const absolutePath = path.resolve(projectDir, filePath)

  if (!isWithinProjectDir(absolutePath, projectDir)) {
    return null
  }

  return isExistingFile(absolutePath) ? absolutePath : null
}

export const getEntrypoint = async ({
  filePath,
  projectDir = process.cwd(),
  onSuccess = (message: string) => console.log(message),
  onError = (message: string) => console.error(message),
  onWarning = (message: string) => console.warn(kleur.yellow(message)),
}: EntrypointOptions): Promise<string | null> => {
  try {
    const validatedProjectDir = validateProjectDir(projectDir)

    if (filePath) {
      const validatedPath = validateFilePath(filePath, validatedProjectDir)
      if (validatedPath) {
        const relativePath = path.relative(validatedProjectDir, validatedPath)
        onSuccess(`Using provided file: '${relativePath}'`)
        return validatedPath
      }
      onError(kleur.red(`File not found or invalid: '${filePath}'`))
      return null
    }

    const projectConfig = await loadRuntimeProjectConfig(validatedProjectDir)
    const configEntrypoint =
      projectConfig?.mainEntrypoint ?? projectConfig?.libraryEntrypoint
    if (configEntrypoint && typeof configEntrypoint === "string") {
      const validatedConfigPath = validateFilePath(
        configEntrypoint,
        validatedProjectDir,
      )
      if (validatedConfigPath) {
        const relativePath = path.relative(
          validatedProjectDir,
          validatedConfigPath,
        )
        onSuccess(`Using entrypoint from tscircuit config: '${relativePath}'`)
        return validatedConfigPath
      }
    }

    const commonLocations = [
      "index.tsx",
      "index.ts",
      "index.circuit.tsx",
      "main.tsx",
      "main.circuit.tsx",
      "lib/index.tsx",
      "lib/index.ts",
      "lib/index.circuit.tsx",
      "lib/main.tsx",
      "lib/main.circuit.tsx",
      "src/index.tsx",
      "src/index.ts",
      "src/index.circuit.tsx",
      "src/main.tsx",
      "src/main.circuit.tsx",
    ].map((location) => path.resolve(validatedProjectDir, location))

    const existingCommonEntrypoints = commonLocations.filter(
      (entrypoint) =>
        isExistingFile(entrypoint) &&
        isWithinProjectDir(entrypoint, validatedProjectDir),
    )

    if (existingCommonEntrypoints.length > 1) {
      const chosenEntrypoint = path.relative(
        validatedProjectDir,
        existingCommonEntrypoints[0],
      )
      const ignoredEntrypoints = existingCommonEntrypoints
        .slice(1)
        .map((entrypoint) => path.relative(validatedProjectDir, entrypoint))
      onWarning(
        `Multiple common entrypoints found. Choosing '${chosenEntrypoint}' and ignoring: ${ignoredEntrypoints.map((entrypoint) => `'${entrypoint}'`).join(", ")}.`,
      )
    }

    const recursiveEntrypoints = findEntrypointsRecursively(
      validatedProjectDir,
      validatedProjectDir,
    )
    const possibleEntrypoints = [...commonLocations, ...recursiveEntrypoints]

    for (const entrypoint of possibleEntrypoints) {
      if (
        isExistingFile(entrypoint) &&
        isWithinProjectDir(entrypoint, validatedProjectDir)
      ) {
        const relativePath = path.relative(validatedProjectDir, entrypoint)
        onSuccess(`Detected entrypoint: '${relativePath}'`)
        return entrypoint
      }
    }

    onError(
      kleur.red(
        "No entrypoint found. Run 'tsci init' to bootstrap a basic project or specify a file with 'tsci push <file>'",
      ),
    )
    return null
  } catch (error) {
    onError(
      kleur.red(
        `Error detecting entrypoint: ${error instanceof Error ? error.message : "Unknown error"}`,
      ),
    )
    return null
  }
}
