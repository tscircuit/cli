import micromatch from "micromatch"

/** Default directories and patterns ignored by the CLI */
export const DEFAULT_IGNORED_PATTERNS = [
  "**/node_modules/**",
  // Allow watching top-level node_modules dist/index.js files and their parent directories
  "!node_modules{,/*,/*/dist,/*/dist/index.js,/@*,/@*/*,/@*/*/dist,/@*/*/dist/index.js}",
  // Re-ignore loose files directly in node_modules
  "node_modules/*.{js,ts,json}",
  "**/.git/**",
  "**/.vscode/**",
  // Ignore any directory that starts with a dot
  "**/.*/*",
  // Ignore dotfiles at the project root such as .env
  "**/.*",
]

const toPosixPath = (value: string) =>
  value
    .replace(/\\/g, "/")
    .replace(/^(\.\/)+/, "")
    .replace(/^\/+/, "")

const escapeBraceCommas = (value: string) => value.replace(/,/g, "\\,")

export const expandIgnorePattern = (pattern: string): string[] => {
  const trimmed = pattern.trim()
  if (!trimmed) return []

  const isNegated = trimmed.startsWith("!")
  const rawBody = isNegated ? trimmed.slice(1) : trimmed
  const hasTrailingSlash = /[/\\]+$/.test(rawBody)
  const cleaned = toPosixPath(rawBody).replace(/\/+$/, "")

  if (!cleaned) return []

  const prefix = isNegated ? "!" : ""

  // If the pattern already contains glob characters assume it's complete
  if (/[\*\?\[\]\{\}]/.test(cleaned)) {
    return [`${prefix}${cleaned}`]
  }

  const hasSlash = cleaned.includes("/")

  if (hasTrailingSlash) {
    // Explicit directory pattern (e.g. "datasheets/" or "dist/private/")
    const escaped = escapeBraceCommas(cleaned)
    return hasSlash
      ? [`${prefix}${cleaned}/**/*`]
      : [`${prefix}{${escaped}/**/*,**/${escaped}/**/*}`]
  }

  if (hasSlash) {
    // Anchored relative path (e.g. "src/draft.tsx" or "dist/private")
    const escaped = escapeBraceCommas(cleaned)
    return [`${prefix}{${escaped},${escaped}/**/*}`]
  }

  // Single segment without globs (e.g. "secret.txt" or "datasheets")
  const escaped = escapeBraceCommas(cleaned)
  return [
    `${prefix}{${escaped},**/${escaped},${escaped}/**/*,**/${escaped}/**/*}`,
  ]
}

export const normalizeIgnorePatterns = (patterns: string[] = []): string[] =>
  patterns.flatMap(expandIgnorePattern)

export const normalizeIgnorePattern = (pattern: string) => {
  const expanded = expandIgnorePattern(pattern)
  return expanded[0] ?? ""
}

export const shouldIgnorePath = (
  relativePath: string,
  configIgnored: string[] = [],
): boolean => {
  const normalizedPath = toPosixPath(relativePath)
  if (!normalizedPath) return false
  const extraPatterns = normalizeIgnorePatterns(configIgnored)
  return (
    micromatch(
      [normalizedPath],
      [...DEFAULT_IGNORED_PATTERNS, ...extraPatterns],
    ).length > 0
  )
}
