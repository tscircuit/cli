/** Serialize JSON for an inline HTML script without allowing script termination. */
export const serializeScriptValue = (value: unknown): string => {
  const serialized = JSON.stringify(value)
  if (serialized === undefined) return "undefined"
  return serialized
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029")
}
