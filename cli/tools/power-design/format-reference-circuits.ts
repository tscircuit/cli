import type { downloadReferenceCircuits } from "lib/power-design/download-reference-circuits"

export function formatReferenceCircuits(
  downloads: Awaited<ReturnType<typeof downloadReferenceCircuits>>["downloads"],
) {
  if (!downloads.length)
    return "No matching published reference circuits. No files created."
  return [
    `Downloaded ${downloads.length} reference circuit${downloads.length === 1 ? "" : "s"}:`,
    ...downloads.map((download) => {
      const { configuration, sourceFilePath } = download
      const previewPath =
        sourceFilePath &&
        (/^[a-zA-Z0-9_./-]+$/.test(sourceFilePath)
          ? sourceFilePath
          : `'${sourceFilePath.replaceAll("'", `'"'"'`)}'`)
      return [
        "",
        `Reference: https://tscircuit.com/${download.name}`,
        `Input: ${configuration.inputMinVolts}–${configuration.inputMaxVolts} V`,
        `Output: ${configuration.outputVolts} V`,
        `Maximum load: ${configuration.maxLoadAmps} A`,
        `Saved to: ${download.directory}`,
        ...(sourceFilePath
          ? [
              "",
              "Example usage (from this directory):",
              `  import PowerSupply from ${JSON.stringify(sourceFilePath.replace(/\.[cm]?[jt]sx?$/, ""))}`,
              "",
              "  export default () => <PowerSupply />",
              "",
              "Preview:",
              `  tsci dev ${previewPath}`,
            ]
          : [
              `Circuit JSON: ${download.circuitJsonFilePath}`,
              "This reference does not publish TSX source.",
            ]),
      ].join("\n")
    }),
  ].join("\n")
}
