const abbreviateValue = (value: unknown, seen: WeakSet<object>): unknown => {
  if (typeof value === "string") return value.slice(0, 100)
  if (value === null || typeof value !== "object") return value
  if (seen.has(value)) return "[Circular]"

  seen.add(value)
  try {
    if (Array.isArray(value)) {
      return value.map((item) => abbreviateValue(item, seen))
    }
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, abbreviateValue(v, seen)]),
    )
  } finally {
    seen.delete(value)
  }
}

export const abbreviateStringifyObject = (obj: any) => {
  if (obj === null || obj === undefined) return obj
  if (typeof obj !== "object") return obj
  return JSON.stringify(abbreviateValue(obj, new WeakSet()))
}
