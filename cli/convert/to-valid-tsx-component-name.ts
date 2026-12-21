import ts from "typescript"

export const toValidTsxComponentName = (stem: string): string => {
  const identifier = Array.from(stem, (character) =>
    ts.isIdentifierPart(character.codePointAt(0)!, ts.ScriptTarget.Latest)
      ? character
      : "_",
  ).join("")

  const firstCharacter = identifier.codePointAt(0)
  if (
    firstCharacter === undefined ||
    !ts.isIdentifierStart(firstCharacter, ts.ScriptTarget.Latest)
  ) {
    return `_${identifier}`
  }

  const token = ts
    .createScanner(
      ts.ScriptTarget.Latest,
      true,
      ts.LanguageVariant.Standard,
      identifier,
    )
    .scan()
  const isReserved =
    (token >= ts.SyntaxKind.FirstReservedWord &&
      token <= ts.SyntaxKind.LastFutureReservedWord) ||
    token === ts.SyntaxKind.AwaitKeyword ||
    identifier === "eval" ||
    identifier === "arguments"

  return isReserved ? `_${identifier}` : identifier
}
