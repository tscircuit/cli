import * as ts from "typescript"
import * as path from "path"
import * as fs from "fs"

interface NodeModuleDependency {
  /** The package name (e.g., "react" or "@tscircuit/core") */
  packageName: string
  /** The import path used in the source (e.g., "react/jsx-runtime") */
  importPath: string
  /** Resolved absolute file paths for this dependency */
  resolvedFiles: string[]
}

function getAllDependencyPackages(projectDir: string): Set<string> {
  const packageJsonPath = path.join(projectDir, "package.json")
  const allPackages = new Set<string>()

  if (!fs.existsSync(packageJsonPath)) {
    return allPackages
  }

  try {
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"))
    const deps = packageJson.dependencies || {}
    const devDeps = packageJson.devDependencies || {}

    for (const packageName of Object.keys(deps)) {
      allPackages.add(packageName)
    }
    for (const packageName of Object.keys(devDeps)) {
      allPackages.add(packageName)
    }
  } catch (error) {
    console.warn("Failed to parse package.json for dependencies:", error)
  }

  return allPackages
}

/**
 * Extracts all node_modules imports from a source file
 */
export function getNodeModuleImports(filePath: string): string[] {
  const absolutePath = path.resolve(filePath)

  if (!fs.existsSync(absolutePath)) {
    return []
  }

  const content = fs.readFileSync(absolutePath, "utf-8")
  const sourceFile = ts.createSourceFile(
    absolutePath,
    content,
    ts.ScriptTarget.Latest,
    true,
  )

  const imports = new Set<string>()

  function visit(node: ts.Node) {
    // Handle static imports and exports
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const moduleSpecifier = node.moduleSpecifier
      if (moduleSpecifier && ts.isStringLiteral(moduleSpecifier)) {
        const importPath = moduleSpecifier.text
        // Include any import that is not relative (doesn't start with . or /)
        if (!importPath.startsWith(".") && !importPath.startsWith("/")) {
          imports.add(importPath)
        }
      }
    }

    // Handle dynamic imports
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const argument = node.arguments[0]
      if (argument && ts.isStringLiteral(argument)) {
        const importPath = argument.text
        if (!importPath.startsWith(".") && !importPath.startsWith("/")) {
          imports.add(importPath)
        }
      }
    }

    // Handle require() calls
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "require"
    ) {
      const argument = node.arguments[0]
      if (argument && ts.isStringLiteral(argument)) {
        const importPath = argument.text
        if (!importPath.startsWith(".") && !importPath.startsWith("/")) {
          imports.add(importPath)
        }
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)

  return Array.from(imports)
}

/**
 * Extracts the package name from an import path
 * e.g., "react/jsx-runtime" -> "react"
 * e.g., "@tscircuit/core/components" -> "@tscircuit/core"
 */
function getPackageNameFromImport(importPath: string): string {
  if (importPath.startsWith("@")) {
    // Scoped package
    const parts = importPath.split("/")
    return `${parts[0]}/${parts[1]}`
  }
  // Regular package
  return importPath.split("/")[0]
}

const EXPORT_CONDITION_KEYS = [
  "browser",
  "import",
  "module",
  "default",
  "require",
  "node",
] as const

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value)

const isExportSubpathMap = (exportsField: Record<string, unknown>): boolean => {
  const keys = Object.keys(exportsField)
  return keys.length > 0 && keys.every((key) => key.startsWith("."))
}

const collectExportTargets = (
  value: unknown,
  results: string[] = [],
  depth = 0,
): string[] => {
  if (depth > 8 || value == null) return results

  if (typeof value === "string") {
    results.push(value)
    return results
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectExportTargets(item, results, depth + 1)
    }
    return results
  }

  if (isPlainObject(value)) {
    for (const key of EXPORT_CONDITION_KEYS) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        collectExportTargets(value[key], results, depth + 1)
      }
    }

    for (const [key, nested] of Object.entries(value)) {
      if (
        key === "types" ||
        (EXPORT_CONDITION_KEYS as readonly string[]).includes(key)
      ) {
        continue
      }
      collectExportTargets(nested, results, depth + 1)
    }
  }

  return results
}

const resolvePackageExportTargets = (
  exportsField: unknown,
  subpathKey: string,
): { targets: string[]; blocked: boolean } => {
  if (exportsField == null) {
    return { targets: [], blocked: false }
  }

  if (typeof exportsField === "string" || Array.isArray(exportsField)) {
    if (subpathKey !== ".") {
      return { targets: [], blocked: false }
    }
    return { targets: collectExportTargets(exportsField), blocked: false }
  }

  if (!isPlainObject(exportsField)) {
    return { targets: [], blocked: false }
  }

  if (!isExportSubpathMap(exportsField)) {
    if (subpathKey !== ".") {
      return { targets: [], blocked: false }
    }
    return { targets: collectExportTargets(exportsField), blocked: false }
  }

  if (Object.prototype.hasOwnProperty.call(exportsField, subpathKey)) {
    const exactValue = exportsField[subpathKey]
    if (exactValue === null) {
      return { targets: [], blocked: true }
    }
    return { targets: collectExportTargets(exactValue), blocked: false }
  }

  if (subpathKey === ".") {
    return { targets: [], blocked: false }
  }

  // Match single-wildcard export patterns (e.g. "./*": "./dist/*.mjs")
  // choosing the most specific key (longest prefix, then longest suffix).
  let bestMatch: {
    key: string
    prefixLength: number
    suffixLength: number
    matched: string
  } | null = null

  for (const key of Object.keys(exportsField)) {
    const starIndex = key.indexOf("*")
    if (starIndex === -1 || key.indexOf("*", starIndex + 1) !== -1) {
      continue
    }

    const prefix = key.slice(0, starIndex)
    const suffix = key.slice(starIndex + 1)

    if (
      subpathKey.startsWith(prefix) &&
      subpathKey.endsWith(suffix) &&
      subpathKey.length >= prefix.length + suffix.length
    ) {
      const matched = subpathKey.slice(
        prefix.length,
        subpathKey.length - suffix.length,
      )
      if (
        !bestMatch ||
        prefix.length > bestMatch.prefixLength ||
        (prefix.length === bestMatch.prefixLength &&
          suffix.length > bestMatch.suffixLength)
      ) {
        bestMatch = {
          key,
          prefixLength: prefix.length,
          suffixLength: suffix.length,
          matched,
        }
      }
    }
  }

  if (!bestMatch) {
    return { targets: [], blocked: false }
  }

  const patternValue = exportsField[bestMatch.key]
  if (patternValue === null) {
    return { targets: [], blocked: true }
  }

  const rawTargets = collectExportTargets(patternValue)
  return {
    targets: rawTargets.map((target) =>
      target.replaceAll("*", bestMatch.matched),
    ),
    blocked: false,
  }
}

/**
 * Resolves a node_modules import to actual file paths
 * Searches in both the project's node_modules and parent directories for hoisted packages
 */
export function resolveNodeModuleImport({
  importPath,
  projectDir,
  searchFromDir,
}: {
  importPath: string
  projectDir: string
  searchFromDir?: string
}): string[] {
  const packageName = getPackageNameFromImport(importPath)

  // Try to find the package in multiple locations:
  // 1. Project's node_modules
  // 2. If searchFromDir is provided (e.g., inside a local package), search upwards
  const searchPaths: string[] = [
    path.join(projectDir, "node_modules", packageName),
  ]

  if (searchFromDir) {
    // Walk up the directory tree from searchFromDir to find node_modules
    let currentDir = path.dirname(searchFromDir)
    const projectDirNormalized = path.normalize(projectDir)

    while (currentDir.startsWith(projectDirNormalized)) {
      const candidatePath = path.join(currentDir, "node_modules", packageName)
      if (!searchPaths.includes(candidatePath)) {
        searchPaths.push(candidatePath)
      }

      const parentDir = path.dirname(currentDir)
      if (parentDir === currentDir) break
      currentDir = parentDir
    }
  }

  let packageDir: string | undefined
  for (const candidatePath of searchPaths) {
    if (fs.existsSync(candidatePath)) {
      packageDir = candidatePath
      break
    }
  }

  if (!packageDir) {
    return []
  }

  const normalizedPackageDir = path.resolve(packageDir)

  // Read package.json to find entry points (may not exist for some packages like KiCad libraries from GitHub)
  const packageJsonPath = path.join(packageDir, "package.json")
  const hasPackageJson = fs.existsSync(packageJsonPath)
  const packageJson = hasPackageJson
    ? JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"))
    : null
  const resolvedFiles: string[] = []

  const addResolvedFile = (candidatePath: string): boolean => {
    const resolved = path.resolve(candidatePath)
    if (
      resolved !== normalizedPackageDir &&
      !resolved.startsWith(`${normalizedPackageDir}${path.sep}`)
    ) {
      return false
    }

    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      if (!resolvedFiles.includes(resolved)) {
        resolvedFiles.push(resolved)
      }
      return true
    }

    return false
  }

  // If importing a subpath (e.g., "react/jsx-runtime" or "kicad-libraries/footprints/file.kicad_mod")
  // This should work even without a package.json
  if (importPath !== packageName) {
    const subpath = importPath.slice(packageName.length + 1)

    if (packageJson?.exports != null) {
      const { targets: subpathTargets, blocked } = resolvePackageExportTargets(
        packageJson.exports,
        `./${subpath}`,
      )
      if (blocked) {
        return []
      }
      for (const target of subpathTargets) {
        addResolvedFile(path.resolve(normalizedPackageDir, target))
      }
    }

    if (resolvedFiles.length === 0) {
      const possiblePaths = [
        path.join(packageDir, subpath),
        path.join(packageDir, `${subpath}.js`),
        path.join(packageDir, `${subpath}.mjs`),
        path.join(packageDir, `${subpath}.cjs`),
        path.join(packageDir, `${subpath}.ts`),
        path.join(packageDir, `${subpath}.tsx`),
        path.join(packageDir, subpath, "index.js"),
        path.join(packageDir, subpath, "index.mjs"),
        path.join(packageDir, subpath, "index.cjs"),
        path.join(packageDir, subpath, "index.ts"),
        path.join(packageDir, subpath, "index.tsx"),
      ]

      for (const p of possiblePaths) {
        if (addResolvedFile(p)) {
          break
        }
      }
    }

    if (resolvedFiles.length > 0) {
      return resolvedFiles
    }
  }

  // If no package.json and we found subpath files, return them
  // This handles packages like KiCad libraries installed from GitHub that don't have package.json
  if (!hasPackageJson) {
    return resolvedFiles
  }

  // Main entry points from package.json
  const { targets: rootExportTargets } = resolvePackageExportTargets(
    packageJson.exports,
    ".",
  )
  const entryPoints = [
    packageJson.main,
    packageJson.module,
    ...rootExportTargets,
  ].filter((entry): entry is string => typeof entry === "string")

  for (const entry of entryPoints) {
    addResolvedFile(path.resolve(normalizedPackageDir, entry))
  }

  // Fallback to common entry point locations
  if (resolvedFiles.length === 0) {
    const fallbackPaths = [
      path.join(packageDir, "index.js"),
      path.join(packageDir, "index.mjs"),
      path.join(packageDir, "index.cjs"),
      path.join(packageDir, "index.ts"),
      path.join(packageDir, "index.tsx"),
      path.join(packageDir, "dist", "index.js"),
      path.join(packageDir, "dist", "index.mjs"),
      path.join(packageDir, "dist", "index.cjs"),
      path.join(packageDir, "lib", "index.js"),
      path.join(packageDir, "src", "index.ts"),
      path.join(packageDir, "src", "index.tsx"),
    ]

    for (const p of fallbackPaths) {
      if (addResolvedFile(p)) {
        break
      }
    }
  }

  return resolvedFiles
}

/**
 * Recursively collects all node_modules files used by a source file and its dependencies
 */
export function collectAllNodeModuleDependencies(
  entryFilePath: string,
  projectDir: string,
  maxDepth = 10,
): Map<string, string[]> {
  const visited = new Set<string>()
  const nodeModuleFiles = new Map<string, string[]>() // importPath -> resolved files

  function processFile(filePath: string, depth: number) {
    const normalizedFilePath = path.resolve(filePath)
    if (depth > maxDepth || visited.has(normalizedFilePath)) {
      return
    }
    visited.add(normalizedFilePath)

    const imports = getNodeModuleImports(normalizedFilePath)

    for (const importPath of imports) {
      if (!nodeModuleFiles.has(importPath)) {
        const resolvedFiles = resolveNodeModuleImport({
          importPath,
          projectDir,
          searchFromDir: normalizedFilePath,
        })
        if (resolvedFiles.length > 0) {
          nodeModuleFiles.set(importPath, resolvedFiles)

          // Recursively process the resolved files
          for (const resolvedFile of resolvedFiles) {
            processFile(resolvedFile, depth + 1)
          }
        }
      }
    }

    // Also process local dependencies
    const localDeps = getLocalDependencies(normalizedFilePath)
    for (const localDep of localDeps) {
      processFile(localDep, depth)
    }
  }

  function getLocalDependencies(filePath: string): string[] {
    const absolutePath = path.resolve(filePath)
    const baseDir = path.dirname(absolutePath)

    if (!fs.existsSync(absolutePath)) {
      return []
    }

    const content = fs.readFileSync(absolutePath, "utf-8")
    const sourceFile = ts.createSourceFile(
      absolutePath,
      content,
      ts.ScriptTarget.Latest,
      true,
    )

    const dependencies: string[] = []

    const addLocalImport = (importPath: string) => {
      if (!importPath.startsWith(".")) return
      const resolved = resolveLocalImport(importPath, baseDir)
      if (resolved) dependencies.push(resolved)
    }

    function visit(node: ts.Node) {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        const moduleSpecifier = node.moduleSpecifier
        if (moduleSpecifier && ts.isStringLiteral(moduleSpecifier)) {
          addLocalImport(moduleSpecifier.text)
        }
      }

      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword
      ) {
        const argument = node.arguments[0]
        if (argument && ts.isStringLiteral(argument)) {
          addLocalImport(argument.text)
        }
      }

      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "require"
      ) {
        const argument = node.arguments[0]
        if (argument && ts.isStringLiteral(argument)) {
          addLocalImport(argument.text)
        }
      }

      ts.forEachChild(node, visit)
    }

    visit(sourceFile)
    return dependencies
  }

  function resolveLocalImport(
    importPath: string,
    baseDir: string,
  ): string | null {
    const extensions = [".tsx", ".ts", ".jsx", ".js", ".mjs", ".cjs"]
    const resolvedPath = path.resolve(baseDir, importPath)

    if (fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile()) {
      return resolvedPath
    }

    for (const ext of extensions) {
      const pathWithExt = resolvedPath + ext
      if (fs.existsSync(pathWithExt) && fs.statSync(pathWithExt).isFile()) {
        return pathWithExt
      }
    }

    if (
      fs.existsSync(resolvedPath) &&
      fs.statSync(resolvedPath).isDirectory()
    ) {
      for (const ext of extensions) {
        const indexPath = path.join(resolvedPath, `index${ext}`)
        if (fs.existsSync(indexPath) && fs.statSync(indexPath).isFile()) {
          return indexPath
        }
      }
    }

    return null
  }

  processFile(entryFilePath, 0)
  return nodeModuleFiles
}

/**
 * Directories that should be excluded when collecting package files
 */
const EXCLUDED_PACKAGE_DIRECTORIES = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  ".turbo",
  "coverage",
  ".cache",
  "tmp",
  "temp",
])

/**
 * Recursively collects all files from a local package directory
 * Prioritizes transpiled files (dist/, build/) over source files to avoid
 * path alias resolution issues in the browser
 */
function collectLocalPackageFiles(packageDir: string): string[] {
  // First, check if there's a dist/ or build/ directory with transpiled files
  const buildDirs = ["dist", "build"]

  // Check build directories in order
  for (const dirName of buildDirs) {
    const dirPath = path.join(packageDir, dirName)
    if (fs.existsSync(dirPath)) {
      const files = walkDirectory(dirPath, new Set())
      if (files.length > 0) {
        // Also include package.json for metadata
        const packageJsonPath = path.join(packageDir, "package.json")
        if (fs.existsSync(packageJsonPath)) {
          files.push(packageJsonPath)
        }
        return files
      }
    }
  }

  // Fall back to collecting all source files (excluding build directories)
  return walkDirectory(packageDir, EXCLUDED_PACKAGE_DIRECTORIES)
}

function walkDirectory(dir: string, excludedDirs: Set<string>): string[] {
  const files: string[] = []

  if (!fs.existsSync(dir)) return files

  const entries = fs.readdirSync(dir, { withFileTypes: true })

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      // Skip excluded directories
      if (excludedDirs.has(entry.name)) {
        continue
      }
      files.push(...walkDirectory(fullPath, excludedDirs))
    } else if (entry.isFile()) {
      files.push(fullPath)
    }
  }

  return files
}

const RUNTIME_PROVIDED_PACKAGES = new Set([
  "react",
  "react-dom",
  "react/jsx-runtime",
  "tscircuit",
  "@tscircuit/core",
  "@tscircuit/props",
  "tslib",
])

/**
 * Check if a package is provided by the runtime and should not be uploaded
 */
function isRuntimeProvidedPackage(packageName: string): boolean {
  // Check exact match
  if (RUNTIME_PROVIDED_PACKAGES.has(packageName)) {
    return true
  }

  // Check if it's a subpath of a runtime package
  for (const runtimePkg of RUNTIME_PROVIDED_PACKAGES) {
    if (packageName.startsWith(`${runtimePkg}/`)) {
      return true
    }
  }

  return false
}

export function getAllNodeModuleFilePaths(
  entryFilePath: string,
  projectDir: string,
): string[] {
  const allDependencyPackages = getAllDependencyPackages(projectDir)

  // Early return if no dependencies are defined
  if (allDependencyPackages.size === 0) {
    return []
  }

  // Collect all node_modules dependencies from the entry file
  const dependencies = collectAllNodeModuleDependencies(
    entryFilePath,
    projectDir,
  )

  // Ensure all direct dependencies are included even if not imported
  for (const packageName of allDependencyPackages) {
    if (dependencies.has(packageName)) continue

    const resolvedFiles = resolveNodeModuleImport({
      importPath: packageName,
      projectDir,
      searchFromDir: entryFilePath,
    })

    if (resolvedFiles.length > 0) {
      dependencies.set(packageName, resolvedFiles)
    }
  }

  const processedPackages = new Set<string>()
  const allFiles = new Set<string>()

  // Iterate through all discovered dependencies
  for (const [importPath, resolvedFiles] of dependencies.entries()) {
    const packageName = getPackageNameFromImport(importPath)

    if (isRuntimeProvidedPackage(packageName)) {
      continue
    }

    if (!processedPackages.has(packageName)) {
      processedPackages.add(packageName)

      // Use the first resolved file to find the package directory
      // The resolved files are the actual entry points we found
      if (resolvedFiles.length > 0) {
        const firstResolvedFile = resolvedFiles[0]
        // Find the package directory by walking up from the resolved file
        let packageDir = path.dirname(firstResolvedFile)
        let hasPackageJson = false

        // Walk up until we find the package.json for this package OR
        // we reach the expected node_modules/packageName directory
        while (packageDir.includes("node_modules")) {
          const packageJsonPath = path.join(packageDir, "package.json")
          if (fs.existsSync(packageJsonPath)) {
            try {
              const pkgJson = JSON.parse(
                fs.readFileSync(packageJsonPath, "utf-8"),
              )
              if (pkgJson.name === packageName) {
                // Found the right package directory
                hasPackageJson = true
                break
              }
            } catch {
              // Continue searching
            }
          }

          // For packages without package.json (e.g., KiCad libraries from GitHub),
          // check if we're at the expected node_modules/packageName location
          const expectedPackagePath = packageName.startsWith("@")
            ? `node_modules/${packageName}` // @scope/package
            : `node_modules/${packageName}` // regular package
          if (
            packageDir.endsWith(expectedPackagePath) ||
            packageDir.endsWith(expectedPackagePath.replace(/\//g, path.sep))
          ) {
            // We're at the expected package directory
            break
          }

          const parentDir = path.dirname(packageDir)
          if (parentDir === packageDir) break
          packageDir = parentDir
        }

        // For packages WITH package.json, collect all files from the package directory
        // For packages WITHOUT package.json (e.g., KiCad libraries), only upload the specific resolved files
        if (fs.existsSync(packageDir)) {
          if (hasPackageJson) {
            const packageFiles = collectLocalPackageFiles(packageDir)
            packageFiles.forEach((file) => allFiles.add(file))
          } else {
            // Only add the specifically resolved files for packages without package.json
            // This avoids uploading hundreds of unnecessary files from KiCad libraries
            for (const file of resolvedFiles) {
              allFiles.add(file)
            }
          }
        }
      }
    }
  }

  return Array.from(allFiles)
}
