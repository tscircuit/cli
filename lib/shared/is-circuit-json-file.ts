export const isCircuitJsonFile = (filePath: string) => {
  const normalizedPath = filePath.trim().toLowerCase().replaceAll("\\", "/")
  return (
    normalizedPath === "circuit.json" ||
    normalizedPath.endsWith(".circuit.json") ||
    normalizedPath.endsWith("/circuit.json")
  )
}
