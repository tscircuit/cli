import type { AnyCircuitElement } from "circuit-json"
import { convertCircuitJsonToTscircuit } from "circuit-json-to-tscircuit"

export function createKicadReferenceBinding(modContent: string) {
  let marker = "__TSCI_INSTANCE_REFERENCE__"
  while (modContent.includes(marker)) marker += "_"

  // Skip complete strings as well as matching text headers, so text resembling
  // an S-expression inside a quoted label cannot become a reference field.
  const stringToken = '"(?:\\\\.|[^"\\\\])*"'
  const textHeader = new RegExp(
    `;[^\\r\\n]*|${stringToken}|(\\((fp_text|property)\\s+)(${stringToken}|[^\\s()"]+)(\\s+)(${stringToken}|[^\\s()"]+)`,
    "g",
  )
  const markedContent = modContent.replace(
    textHeader,
    (match, header, token, role, space, value) => {
      if (!header) return match
      const isReference =
        token === "fp_text"
          ? role === "reference" || role === '"reference"'
          : role === "Reference" || role === '"Reference"'
      const markedValue = isReference
        ? `"${marker}"`
        : value.replace(/\$\{REFERENCE\}|%R/g, marker)
      return `${header}${role}${space}${markedValue}`
    },
  )

  return {
    modContent: markedContent,
    generateTsx(circuitJson: AnyCircuitElement[], componentName: string) {
      const expressions = new Map<string, string>()
      const markedJson = circuitJson.map((element) => {
        if (!("text" in element) || !element.text?.includes(marker))
          return element
        const textToken = `${marker}${expressions.size}`
        // Encode literal segments as JS strings, preserving quotes, slashes,
        // backticks and other KiCad variable substitutions without evaluating them.
        const expression =
          element.text === marker
            ? "props.name"
            : element.text
                .split(marker)
                .map((part) => JSON.stringify(part))
                .join(" + props.name + ")
        expressions.set(textToken, expression)
        return { ...element, text: textToken }
      })
      let tsx = convertCircuitJsonToTscircuit(markedJson, { componentName })
      for (const [textToken, expression] of expressions) {
        tsx = tsx.replaceAll(`text="${textToken}"`, `text={${expression}}`)
      }
      return tsx
    },
  }
}
