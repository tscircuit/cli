import * as ts from "typescript"
import * as path from "path"
import * as fs from "fs"

export function getLocalFileDependencies(pathToTsxFile: string): string[] {
  const absolutePath = path.resolve(pathToTsxFile)
  const baseDir = path.dirname(absolutePath)
  const content = fs.readFileSync(absolutePath, "utf-8")
  const sourceFile = ts.createSourceFile(
    absolutePath,
    content,
    ts.ScriptTarget.Latest,
    true,
  )
  const extensions = [
    ".tsx",
    ".ts",
    ".jsx",
    ".js",
    ".css",
    ".scss",
    ".sass",
    ".less",
  ]
  const specifiers: string[] = []
  const stack: ts.Node[] = [sourceFile]

  while (stack.length > 0) {
    const node = stack.pop()
    if (!node) continue
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const moduleSpecifier = node.moduleSpecifier
      if (
        moduleSpecifier &&
        ts.isStringLiteral(moduleSpecifier) &&
        moduleSpecifier.text.startsWith(".")
      ) {
        specifiers.push(moduleSpecifier.text)
      }
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const argument = node.arguments[0]
      if (
        argument &&
        ts.isStringLiteral(argument) &&
        argument.text.startsWith(".")
      ) {
        specifiers.push(argument.text)
      }
    }
    const children: ts.Node[] = []
    ts.forEachChild(node, (child) => {
      children.push(child)
    })
    for (let index = children.length - 1; index >= 0; index--) {
      const child = children[index]
      if (child) stack.push(child)
    }
  }

  const dependencies = new Set<string>()
  for (const importPath of specifiers) {
    const resolvedPath = path.resolve(baseDir, importPath)
    if (fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile()) {
      dependencies.add(resolvedPath)
      continue
    }
    let matchedWithExtension = false
    for (const ext of extensions) {
      const pathWithExt = resolvedPath + ext
      if (fs.existsSync(pathWithExt) && fs.statSync(pathWithExt).isFile()) {
        dependencies.add(pathWithExt)
        matchedWithExtension = true
        break
      }
    }
    if (matchedWithExtension) continue
    if (
      fs.existsSync(resolvedPath) &&
      fs.statSync(resolvedPath).isDirectory()
    ) {
      for (const ext of extensions) {
        const indexPath = path.join(resolvedPath, `index${ext}`)
        if (fs.existsSync(indexPath) && fs.statSync(indexPath).isFile()) {
          dependencies.add(indexPath)
          break
        }
      }
    }
  }

  return Array.from(dependencies)
}
