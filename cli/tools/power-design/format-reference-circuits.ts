import type { downloadReferenceCircuits } from "lib/power-design/download-reference-circuits"

export function formatReferenceCircuits(
  reference_circuits: Awaited<
    ReturnType<typeof downloadReferenceCircuits>
  >["reference_circuits"],
) {
  if (!reference_circuits.length)
    return "No matching published reference circuits. No files created."
  return [
    `Downloaded ${reference_circuits.length} reference circuit${reference_circuits.length === 1 ? "" : "s"}:`,
    ...reference_circuits.map((circuit) =>
      [
        "",
        `${circuit.chip_name}: ${circuit.input_min_volts}–${circuit.input_max_volts} V input → ${circuit.output_volts} V, up to ${circuit.max_load_amps} A`,
        ...(circuit.source_file ? [`  TSX: ${circuit.source_file}`] : []),
        `  Circuit JSON: ${circuit.circuit_json_file}`,
      ].join("\n"),
    ),
  ].join("\n")
}
