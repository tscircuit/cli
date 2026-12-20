export const parseDirectLcscPartNumber = (query: string): string | null => {
  const normalizedQuery = query.trim().toUpperCase()
  const directPartMatch = normalizedQuery.match(/^C?(\d+)$/)
  if (!directPartMatch || /^0+$/.test(directPartMatch[1])) return null
  return `C${directPartMatch[1]}`
}
