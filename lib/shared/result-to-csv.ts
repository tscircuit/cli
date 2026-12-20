import type {
  ComplexDataType,
  RealDataType,
  ResultType,
} from "lib/types/eecircuit-engine"

const escapeCsvCell = (value: string | number | undefined): string => {
  if (value === undefined) return ""
  const text = String(value)
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

export const resultToCsv = (result: ResultType): string => {
  const uniqueHeaders: string[] = []
  const uniqueData: (RealDataType | ComplexDataType | undefined)[] = []
  const seenHeaders = new Set<string>()

  result.variableNames.forEach((header, index) => {
    if (!seenHeaders.has(header)) {
      seenHeaders.add(header)
      uniqueHeaders.push(header)
      uniqueData.push(result.data[index])
    }
  })

  if (result.dataType === "real") {
    const headers = uniqueHeaders.map((h) => escapeCsvCell(h)).join(",")
    const rows: string[] = []
    for (let i = 0; i < result.numPoints; i++) {
      const row = (uniqueData as (RealDataType | undefined)[])
        .map((d) => escapeCsvCell(d?.values[i]))
        .join(",")
      rows.push(row)
    }
    return [headers, ...rows].join("\n")
  }
  // complex
  const headers = uniqueHeaders
    .flatMap((v) => [`${v}_real`, `${v}_img`])
    .map((h) => escapeCsvCell(h))
    .join(",")
  const rows: string[] = []
  for (let i = 0; i < result.numPoints; i++) {
    const row = (uniqueData as (ComplexDataType | undefined)[])
      .flatMap((d) => {
        const point = d?.values[i]
        return [escapeCsvCell(point?.real), escapeCsvCell(point?.img)]
      })
      .join(",")
    rows.push(row)
  }
  return [headers, ...rows].join("\n")
}
