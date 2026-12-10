import * as path from "node:path"
import * as ts from "typescript"

const CONFIG_MODULE_BASENAMES = new Set([
  "tscircuit.config.ts",
  "tscircuit.config.js",
])

const SOURCE_FILE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"])
const URL_IMPORT_SCHEME_PATTERN = /^(?:blob|data|https?):/
const DYNAMIC_IMPORT_HINT_PATTERN = /\bimport\s*\(/

export function augmentPackageJsonWithTscircuitDependencies(
  rawPackageJsonText: string,
  importedTscircuitPackages: ReadonlyMap<string, string>,
): { content: string; transformed: boolean } {
  if (importedTscircuitPackages.size === 0) {
    return { content: rawPackageJsonText, transformed: false }
  }

  try {
    const parsed = JSON.parse(rawPackageJsonText)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { content: rawPackageJsonText, transformed: false }
    }

    const deps = (parsed.dependencies as Record<string, unknown>) ?? {}
    const devDeps = (parsed.devDependencies as Record<string, unknown>) ?? {}
    const peerDeps = (parsed.peerDependencies as Record<string, unknown>) ?? {}

    const declaresTscircuit =
      "tscircuit" in deps || "tscircuit" in devDeps || "tscircuit" in peerDeps
    if (!declaresTscircuit) {
      return { content: rawPackageJsonText, transformed: false }
    }

    const addedDependencies: Record<string, string> = {}
    let addedCount = 0

    for (const [pkgName, pkgVersion] of importedTscircuitPackages.entries()) {
      if (
        !(pkgName in deps) &&
        !(pkgName in devDeps) &&
        !(pkgName in peerDeps)
      ) {
        addedDependencies[pkgName] = pkgVersion
        addedCount++
      }
    }

    if (addedCount === 0) {
      return { content: rawPackageJsonText, transformed: false }
    }

    const augmented = {
      ...parsed,
      dependencies: {
        ...(parsed.dependencies ?? {}),
        ...addedDependencies,
      },
    }

    return {
      content: `${JSON.stringify(augmented, null, 2)}\n`,
      transformed: true,
    }
  } catch {
    return { content: rawPackageJsonText, transformed: false }
  }
}

function isFunctionBoundary(node: ts.Node): boolean {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node) ||
    ts.isConstructorDeclaration(node)
  )
}

function hasTopLevelAwait(sourceFile: ts.SourceFile): boolean {
  let found = false

  function visit(node: ts.Node) {
    if (found) return

    if (node !== sourceFile && isFunctionBoundary(node)) {
      const namedMember = node as { name?: ts.PropertyName }
      if (namedMember.name && ts.isComputedPropertyName(namedMember.name)) {
        visit(namedMember.name.expression)
      }
      return
    }

    if (
      ts.isAwaitExpression(node) ||
      (ts.isForOfStatement(node) && Boolean(node.awaitModifier)) ||
      (ts.isVariableDeclarationList(node) &&
        (node.flags & ts.NodeFlags.AwaitUsing) === ts.NodeFlags.AwaitUsing)
    ) {
      found = true
      return
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return found
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  if (!ts.canHaveModifiers(node)) return false
  return Boolean(ts.getModifiers(node)?.some((mod) => mod.kind === kind))
}

function stripLeadingModifiers(
  sourceText: string,
  node: ts.Node,
  kindsToStrip: Set<ts.SyntaxKind>,
): string {
  if (!ts.canHaveModifiers(node)) {
    return sourceText.slice(node.getStart(), node.getEnd())
  }
  const modifiers = ts.getModifiers(node) ?? []
  const removals = modifiers
    .filter((mod) => kindsToStrip.has(mod.kind))
    .map((mod) => ({ start: mod.getStart(), end: mod.getEnd() }))
    .sort((a, b) => b.start - a.start)

  let cursorText = sourceText.slice(node.getStart(), node.getEnd())
  const baseOffset = node.getStart()

  for (const removal of removals) {
    const relStart = removal.start - baseOffset
    let relEnd = removal.end - baseOffset
    while (relEnd < cursorText.length && /[ \t]/.test(cursorText[relEnd])) {
      relEnd++
    }
    cursorText = cursorText.slice(0, relStart) + cursorText.slice(relEnd)
  }

  return cursorText
}

function collectBindingIdentifiers(name: ts.BindingName, out: string[]) {
  if (ts.isIdentifier(name)) {
    out.push(name.text)
    return
  }
  for (const element of name.elements) {
    if (ts.isBindingElement(element)) {
      collectBindingIdentifiers(element.name, out)
    }
  }
}

export function transformConfigModuleTopLevelAwait(
  sourceText: string,
  fileName: string,
): { content: string; transformed: boolean } {
  const sourceFile = ts.createSourceFile(
    fileName,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
  )

  if (!hasTopLevelAwait(sourceFile)) {
    return { content: sourceText, transformed: false }
  }

  const topLevelHeader: string[] = []
  const asyncBody: string[] = []
  let reexportCounter = 0

  for (const stmt of sourceFile.statements) {
    if (ts.isImportDeclaration(stmt) || ts.isImportEqualsDeclaration(stmt)) {
      topLevelHeader.push(sourceText.slice(stmt.getStart(), stmt.getEnd()))
      continue
    }

    if (ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt)) {
      topLevelHeader.push(
        stripLeadingModifiers(
          sourceText,
          stmt,
          new Set([ts.SyntaxKind.ExportKeyword, ts.SyntaxKind.DefaultKeyword]),
        ),
      )
      continue
    }

    if (ts.isExportDeclaration(stmt)) {
      if (stmt.isTypeOnly) {
        continue
      }

      if (stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
        const nsIdent = `__tsci_reexport_${reexportCounter++}`
        const specifierLiteral = sourceText.slice(
          stmt.moduleSpecifier.getStart(),
          stmt.moduleSpecifier.getEnd(),
        )
        topLevelHeader.push(`import * as ${nsIdent} from ${specifierLiteral}`)

        if (!stmt.exportClause) {
          asyncBody.push(
            `for (const [__k, __v] of Object.entries(${nsIdent})) { if (__k !== "default" && __k !== "__esModule") __tsci_exports[__k] = __v }`,
          )
        } else if (ts.isNamespaceExport(stmt.exportClause)) {
          asyncBody.push(
            `__tsci_exports[${JSON.stringify(stmt.exportClause.name.text)}] = ${nsIdent}`,
          )
        } else if (ts.isNamedExports(stmt.exportClause)) {
          for (const el of stmt.exportClause.elements) {
            if (el.isTypeOnly) continue
            const localName = (el.propertyName ?? el.name).text
            const exportedName = el.name.text
            if (exportedName === "default") {
              asyncBody.push(
                `__tsci_has_default = true\n__tsci_default = ${nsIdent}[${JSON.stringify(localName)}]`,
              )
            } else {
              asyncBody.push(
                `__tsci_exports[${JSON.stringify(exportedName)}] = ${nsIdent}[${JSON.stringify(localName)}]`,
              )
            }
          }
        }
        continue
      }

      if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
        for (const el of stmt.exportClause.elements) {
          if (el.isTypeOnly) continue
          const localName = (el.propertyName ?? el.name).text
          const exportedName = el.name.text
          if (exportedName === "default") {
            asyncBody.push(
              `__tsci_has_default = true\n__tsci_default = ${localName}`,
            )
          } else {
            asyncBody.push(
              `__tsci_exports[${JSON.stringify(exportedName)}] = ${localName}`,
            )
          }
        }
      }
      continue
    }

    if (ts.isExportAssignment(stmt)) {
      const exprText = sourceText.slice(
        stmt.expression.getStart(),
        stmt.expression.getEnd(),
      )
      asyncBody.push(
        `__tsci_has_default = true\n__tsci_default = (${exprText})`,
      )
      continue
    }

    const isExported = hasModifier(stmt, ts.SyntaxKind.ExportKeyword)
    const isDefault = hasModifier(stmt, ts.SyntaxKind.DefaultKeyword)

    if (isExported && isDefault) {
      const stripped = stripLeadingModifiers(
        sourceText,
        stmt,
        new Set([ts.SyntaxKind.ExportKeyword, ts.SyntaxKind.DefaultKeyword]),
      )
      if (
        (ts.isFunctionDeclaration(stmt) || ts.isClassDeclaration(stmt)) &&
        stmt.name
      ) {
        asyncBody.push(
          `${stripped}\n__tsci_has_default = true\n__tsci_default = ${stmt.name.text}`,
        )
      } else {
        asyncBody.push(
          `__tsci_has_default = true\n__tsci_default = (${stripped})`,
        )
      }
      continue
    }

    if (isExported) {
      const stripped = stripLeadingModifiers(
        sourceText,
        stmt,
        new Set([ts.SyntaxKind.ExportKeyword]),
      )
      asyncBody.push(stripped)

      const names: string[] = []
      if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          collectBindingIdentifiers(decl.name, names)
        }
      } else if (
        (ts.isFunctionDeclaration(stmt) ||
          ts.isClassDeclaration(stmt) ||
          ts.isEnumDeclaration(stmt)) &&
        stmt.name
      ) {
        names.push(stmt.name.text)
      }

      for (const name of names) {
        asyncBody.push(`__tsci_exports[${JSON.stringify(name)}] = ${name}`)
      }
      continue
    }

    asyncBody.push(sourceText.slice(stmt.getStart(), stmt.getEnd()))
  }

  const headerBlock =
    topLevelHeader.length > 0 ? `${topLevelHeader.join("\n")}\n\n` : ""
  const lowered = `${headerBlock}export default (async () => {
  const __tsci_exports = {}
  let __tsci_has_default = false
  let __tsci_default
${asyncBody.join("\n")}
  if (__tsci_has_default) return __tsci_default
  return "config" in __tsci_exports ? __tsci_exports.config : __tsci_exports
})()
`

  return { content: lowered, transformed: true }
}

function pickCollisionFreeIdentifier(
  sourceText: string,
  baseName: string,
): string {
  if (!sourceText.includes(baseName)) {
    return baseName
  }
  let suffix = 1
  while (sourceText.includes(`${baseName}_${suffix}`)) {
    suffix++
  }
  return `${baseName}_${suffix}`
}

function buildDynamicImportHelperDeclaration(helperName: string): string {
  return `function ${helperName}(__tsci_spec, __tsci_opts) {
  return /^(?:blob|data|https?):/.test(String(__tsci_spec))
    ? arguments.length > 1
      ? Function("u", "o", "return import(u, o)")(__tsci_spec, __tsci_opts)
      : Function("u", "return import(u)")(__tsci_spec)
    : arguments.length > 1
      ? import(__tsci_spec, __tsci_opts)
      : import(__tsci_spec)
}`
}

export function rewriteDynamicUrlImports(
  sourceText: string,
  fileName: string,
): { content: string; transformed: boolean } {
  if (!DYNAMIC_IMPORT_HINT_PATTERN.test(sourceText)) {
    return { content: sourceText, transformed: false }
  }

  const sourceFile = ts.createSourceFile(
    fileName,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
  )

  const helperName = pickCollisionFreeIdentifier(
    sourceText,
    "__tsci_dynamic_import",
  )
  let didTransform = false

  function renderRange(start: number, end: number, within?: ts.Node): string {
    const edits: Array<{ start: number; end: number; replacement: string }> = []

    function collect(node: ts.Node) {
      if (
        node !== within &&
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length >= 1
      ) {
        const firstArg = node.arguments[0]
        const isLocalOrBareLiteral =
          ts.isStringLiteralLike(firstArg) &&
          !URL_IMPORT_SCHEME_PATTERN.test(firstArg.text)

        if (!isLocalOrBareLiteral) {
          didTransform = true
          const renderedArgs = node.arguments.map((arg) =>
            renderRange(arg.getStart(sourceFile), arg.getEnd(), arg),
          )
          edits.push({
            start: node.getStart(sourceFile),
            end: node.getEnd(),
            replacement: `${helperName}(${renderedArgs.join(", ")})`,
          })
          return
        }
      }
      ts.forEachChild(node, collect)
    }

    collect(within ?? sourceFile)

    if (edits.length === 0) {
      return sourceText.slice(start, end)
    }

    edits.sort((a, b) => a.start - b.start)
    const chunks: string[] = []
    let cursor = start
    for (const edit of edits) {
      if (edit.start < cursor || edit.end > end) continue
      chunks.push(sourceText.slice(cursor, edit.start), edit.replacement)
      cursor = edit.end
    }
    chunks.push(sourceText.slice(cursor, end))
    return chunks.join("")
  }

  const transformedText = renderRange(0, sourceText.length)
  if (!didTransform) {
    return { content: sourceText, transformed: false }
  }

  const separator = transformedText.endsWith("\n") ? "\n" : "\n\n"
  return {
    content: `${transformedText}${separator}${buildDynamicImportHelperDeclaration(helperName)}\n`,
    transformed: true,
  }
}

export function prepareDevTextFilePayload({
  relativeFilePath,
  rawTextContent,
  importedTscircuitPackages,
}: {
  relativeFilePath: string
  rawTextContent: string
  importedTscircuitPackages: ReadonlyMap<string, string>
}): { textContent: string; transformed: boolean } {
  const normalizedPath = relativeFilePath
    .replace(/\\/g, "/")
    .replace(/^(?:\.\/)+/, "")

  if (normalizedPath === "package.json") {
    const result = augmentPackageJsonWithTscircuitDependencies(
      rawTextContent,
      importedTscircuitPackages,
    )
    return { textContent: result.content, transformed: result.transformed }
  }

  const ext = path.extname(normalizedPath).toLowerCase()
  if (!SOURCE_FILE_EXTENSIONS.has(ext)) {
    return { textContent: rawTextContent, transformed: false }
  }

  let currentText = rawTextContent
  let transformed = false

  const dynamicImportResult = rewriteDynamicUrlImports(
    currentText,
    normalizedPath,
  )
  if (dynamicImportResult.transformed) {
    currentText = dynamicImportResult.content
    transformed = true
  }

  if (CONFIG_MODULE_BASENAMES.has(normalizedPath)) {
    const tlaResult = transformConfigModuleTopLevelAwait(
      currentText,
      normalizedPath,
    )
    if (tlaResult.transformed) {
      currentText = tlaResult.content
      transformed = true
    }
  }

  return { textContent: currentText, transformed }
}
