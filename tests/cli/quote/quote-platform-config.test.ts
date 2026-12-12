import { expect, test } from "bun:test"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test(
  "tsci quote estimate and quote create load project platformConfig when generating Circuit JSON",
  async () => {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: {
        CIRCUITHUB_API_URL: "http://127.0.0.1:9/v1",
        CIRCUITHUB_TOKEN: "",
      },
    })

    await writeFile(
      path.join(tmpDir, "package.json"),
      JSON.stringify({ name: "quote-platform-config-test", type: "module" }),
    )
    await writeFile(
      path.join(tmpDir, "tscircuit.config.ts"),
      `export default {
  platformConfig: {
    footprintLibraryMap: {
      quoteCustomLib: async (footprintName: string) => ({
        footprintCircuitJson:
          footprintName === "two_pad"
            ? [
                {
                  type: "pcb_smtpad",
                  pcb_smtpad_id: "pad_1",
                  shape: "rect",
                  layer: "top",
                  x: -0.6,
                  y: 0,
                  width: 0.5,
                  height: 0.6,
                  port_hints: ["1"],
                },
                {
                  type: "pcb_smtpad",
                  pcb_smtpad_id: "pad_2",
                  shape: "rect",
                  layer: "top",
                  x: 0.6,
                  y: 0,
                  width: 0.5,
                  height: 0.6,
                  port_hints: ["2"],
                },
              ]
            : undefined,
      }),
    },
  },
}
`,
    )
    await writeFile(
      path.join(tmpDir, "board.circuit.tsx"),
      `export default () => (
  <board width="20mm" height="20mm">
    <chip
      name="U1"
      footprint="quoteCustomLib:two_pad"
      manufacturerPartNumber="RC0402FR-0710KL"
    />
  </board>
)
`,
    )

    const jlcpcbEstimate = await runCommand(
      "tsci quote estimate board.circuit.tsx --no-assembly --json",
    )
    expect(jlcpcbEstimate.exitCode).toBe(0)
    const jlcpcbQuote = JSON.parse(jlcpcbEstimate.stdout)
    expect(jlcpcbQuote.features).toMatchObject({
      widthMm: 20,
      heightMm: 20,
      numLayers: 2,
    })

    const circuithubEstimate = await runCommand(
      "tsci quote estimate --circuithub board.circuit.tsx --quantity 5 --json",
    )
    expect(circuithubEstimate.exitCode).toBe(0)
    const circuithubQuote = JSON.parse(circuithubEstimate.stdout)
    expect(circuithubQuote).toMatchObject({
      quantity: 5,
      placements: 1,
      bomLines: 1,
    })

    const dryRunDir = path.join(tmpDir, "circuithub-out")
    const circuithubCreate = await runCommand(
      `tsci quote create --circuithub --dry-run --output-dir ${dryRunDir} board.circuit.tsx --json`,
    )
    expect(circuithubCreate.exitCode).toBe(0)
    const createResult = JSON.parse(circuithubCreate.stdout)
    expect(createResult.files.map((file: any) => file.filename).sort()).toEqual(
      ["board.kicad_pcb", "board.kicad_pro", "board.kicad_sch"],
    )
    const exportedPcb = await readFile(
      path.join(dryRunDir, "board.kicad_pcb"),
      "utf-8",
    )
    expect(exportedPcb).toContain('(pad "1" smd rect')
    expect(exportedPcb).toContain('(pad "2" smd rect')
  },
  { timeout: 120_000 },
)
