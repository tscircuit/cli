import path from "node:path"
import * as ts from "typescript"

export function getReferenceSourceDependencies({
  file_path,
  content_text,
  packageFilePaths,
}: {
  file_path: string
  content_text: string
  packageFilePaths: ReadonlySet<string>
}) {
  const { importedFiles } = ts.preProcessFile(content_text, true, true)
  return importedFiles
    .filter((importedFile) => importedFile.fileName.startsWith("."))
    .map(({ fileName }) => {
      const dependencyPath = path.posix.join(
        path.posix.dirname(file_path),
        fileName,
      )
      if (packageFilePaths.has(dependencyPath)) return dependencyPath
      // Use TypeScript's resolver for extensionless imports, directory indexes
      // and JavaScript specifiers that point to TypeScript sources.
      const { resolvedModule } = ts.resolveModuleName(
        fileName,
        `/${file_path}`,
        {
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          resolveJsonModule: true,
          allowJs: true,
        },
        {
          fileExists: (candidate) => packageFilePaths.has(candidate.slice(1)),
          readFile: () => undefined,
        },
      )
      if (!resolvedModule)
        throw new Error(
          `Published dependency not found: ${fileName} (from ${file_path})`,
        )
      return resolvedModule.resolvedFileName.slice(1)
    })
}
