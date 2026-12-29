import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { getJlcpcbOrderOptions } from "cli/quote/shared"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

const BOARD_SOURCE = `export default () => (
  <board width="20mm" height="20mm">
    <resistor name="R1" resistance="1k" footprint="0402" pcbX={-3} />
    <capacitor name="C1" capacitance="100nF" footprint="0402" pcbX={3} />
  </board>
)
`

test(
  "tsci quote estimate prices a bare board from its source file",
  async () => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    await writeFile(path.join(tmpDir, "board.circuit.tsx"), BOARD_SOURCE)

    // Without assembly no part is looked up, so this runs offline.
    const { stdout, exitCode } = await runCommand(
      "tsci quote estimate board.circuit.tsx --no-assembly --json",
    )

    expect(exitCode).toBe(0)
    const quote = JSON.parse(stdout)
    expect(quote.order).toMatchObject({
      quantity: 5,
      assembledQuantity: 0,
      assembly: "none",
      surfaceFinish: "hasl_lead_free",
      carrier: "dhl",
    })
    expect(quote.order.panelDesignsAssumed).toBe(true)
    expect(quote.summary.grandTotal.label).toContain("one design assumed")
    expect(quote.features).toMatchObject({
      widthMm: 20,
      heightMm: 20,
      numLayers: 2,
      material: "fr4",
    })
    // $2 special offer + $1 lead-free HASL + $1.05 production file check.
    expect(quote.fabricationTotal).toBe(4.05)
    expect(quote.summary.rows[0]).toMatchObject({
      key: "fabrication",
      total: 4.05,
      perBoard: 0.81,
      perBoardUnit: "pcb",
    })
    expect(quote.summary.grandTotal.total).toBe(quote.grandTotal)
  },
  { timeout: 60_000 },
)

test(
  "tsci quote estimate prints the summary table",
  async () => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    await writeFile(path.join(tmpDir, "board.circuit.tsx"), BOARD_SOURCE)

    const { stdout, exitCode } = await runCommand(
      "tsci quote estimate board.circuit.tsx --no-assembly --quantity 10 --carrier ups --shipping-cost 20",
    )

    expect(exitCode).toBe(0)
    expect(stdout).toContain("Quote for board.circuit.tsx")
    // The summary table, from its header to the grand total's range.
    const summary = stdout.slice(
      stdout.indexOf("Total"),
      stdout.indexOf("\n\n", stdout.indexOf("Grand total")),
    )
    const destinationNote = stdout
      .split("\n")
      .find((line) => line.includes("Shipping and taxes assume"))
    expect(destinationNote?.trim()).toMatchInlineSnapshot(
      `"Shipping and taxes assume delivery to the United States with duties paid: 35% import duties and 8.625% sales tax (the rate on tscircuit's orders; it depends on the delivery address). Other destinations are not modelled."`,
    )
    expect(summary).toMatchInlineSnapshot(`
      "Total                   Per board
        PCB fabrication, 10 boards                               $7.05                 $0.71 / PCB
        Additional fees (1)                                      $0.20                 $0.02 / PCB
        Freight only, UPS Express Saver (DDP)                   $20.00                 $2.00 / PCB
        Import duties and taxes (35% of merchandise)             $2.54                 $0.25 / PCB
        Duty and tax disbursement fee                            $4.44                 $0.44 / PCB
        Sales tax (8.625% of merchandise)                        $0.63                 $0.06 / PCB
        ------------------------------------------------------------------------------------------
        Grand total (one design assumed)                        $34.86                 $3.49 / PCB
                                              (range $34.86 to $34.86)"
    `)
  },
  { timeout: 60_000 },
)

test(
  "tsci quote estimate refuses more assembled boards than PCBs",
  async () => {
    const { runCommand } = await getCliTestFixture()

    const { stderr, exitCode } = await runCommand(
      "tsci quote estimate board.circuit.tsx --quantity 5 --assembled 6",
    )

    expect(exitCode).toBe(1)
    expect(stderr.trim()).toMatchInlineSnapshot(
      `"Cannot assemble 6 boards from 5 PCBs; --assembled must not exceed --quantity"`,
    )
  },
  { timeout: 30_000 },
)

test(
  "tsci quote estimate validates its options",
  async () => {
    const { runCommand } = await getCliTestFixture()

    const errorsByFlags: Record<string, string> = {}
    for (const flags of [
      "--quantity 0",
      "--assembled 1.5",
      "--panel-designs 1.5",
      "--pcba cheapest",
      "--finish gold",
      "--carrier fedex",
      "--shipping-cost -1",
    ]) {
      const { stderr, exitCode } = await runCommand(
        `tsci quote estimate ${flags}`,
      )
      expect(exitCode).toBe(1)
      errorsByFlags[flags] = stderr.trim()
    }
    expect(errorsByFlags).toMatchInlineSnapshot(`
      {
        "--assembled 1.5": "error: option '--assembled <count>' argument '1.5' is invalid. Assembled boards must be a positive integer.",
        "--carrier fedex": "error: option '--carrier <carrier>' argument 'fedex' is invalid. Carrier must be one of: dhl, ups.",
        "--finish gold": "error: option '--finish <finish>' argument 'gold' is invalid. Surface finish must be one of: hasl_lead_free, hasl_leaded, enig.",
        "--panel-designs 1.5": "error: option '--panel-designs <count>' argument '1.5' is invalid. Panel design count must be a positive integer.",
        "--pcba cheapest": "error: option '--pcba <type>' argument 'cheapest' is invalid. PCBA type must be one of: auto, economic, standard.",
        "--quantity 0": "error: option '--quantity <count>' argument '0' is invalid. Quantity must be a positive integer.",
        "--shipping-cost -1": "error: option '--shipping-cost <usd>' argument '-1' is invalid. Shipping cost must be a number of at least 0.",
      }
    `)
  },
  { timeout: 60_000 },
)

test(
  "tsci quote create asks which manufacturer to quote with",
  async () => {
    const { runCommand } = await getCliTestFixture()

    const { stderr, exitCode } = await runCommand("tsci quote create")

    expect(exitCode).toBe(1)
    expect(stderr.trim()).toMatchInlineSnapshot(
      `"Choose the manufacturer to quote with: --circuithub. For an offline estimate (JLCPCB, or CircuitHub with --circuithub), use \`tsci quote estimate\`."`,
    )

    const invalidQuantity = await runCommand(
      "tsci quote create --circuithub --quantity 5,0",
    )
    expect(invalidQuantity.exitCode).toBe(1)
    expect(invalidQuantity.stderr.trim()).toMatchInlineSnapshot(
      `"error: option '--quantity <counts>' argument '5,0' is invalid. Quantity must be a positive integer or a comma-separated list of them."`,
    )
  },
  { timeout: 30_000 },
)

test(
  "tsci quote create --circuithub checks its options before signing in",
  async () => {
    const { tmpDir, runCommand } = await getCliTestFixture({
      env: { CIRCUITHUB_TOKEN: undefined, CIRCUITHUB_API_KEY: undefined },
    })
    await writeFile(path.join(tmpDir, "board.circuit.tsx"), BOARD_SOURCE)

    const { stderr, exitCode } = await runCommand(
      "tsci quote create --circuithub board.circuit.tsx --workspace acme",
    )

    expect(exitCode).toBe(1)
    expect(stderr).not.toContain("Sign in to CircuitHub")
    expect(stderr.trim()).toMatchInlineSnapshot(
      `"CircuitHub isn't added yet. Run \`tsci auth add-provider circuithub\` to sign in, then try again."`,
    )
  },
  { timeout: 60_000 },
)

test(
  "tsci quote create --circuithub asks to add CircuitHub first",
  async () => {
    const { runCommand } = await getCliTestFixture({
      env: { CIRCUITHUB_TOKEN: undefined, CIRCUITHUB_API_KEY: undefined },
    })

    const { stderr, exitCode } = await runCommand(
      "tsci quote create --circuithub board.circuit.tsx --workspace acme --export-classification EAR99",
    )

    expect(exitCode).toBe(1)
    expect(stderr.trim()).toMatchInlineSnapshot(
      `"CircuitHub isn't added yet. Run \`tsci auth add-provider circuithub\` to sign in, then try again."`,
    )
  },
  { timeout: 30_000 },
)

test(
  "tsci quote estimate uses the released JLCPCB carrier freight brackets",
  async () => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    await writeFile(path.join(tmpDir, "board.circuit.tsx"), BOARD_SOURCE)

    // No assembly means no catalog lookup. A supplied billable weight isolates
    // the carrier-rate change from PCB/BOM pricing and weight estimation.
    const { stdout, exitCode } = await runCommand(
      "tsci quote estimate board.circuit.tsx --no-assembly --quantity 100 --weight 7.62 --json",
    )
    expect(exitCode).toBe(0)
    const quote = JSON.parse(stdout)
    expect(quote.priceTableVersion).toBe("2026-12-22")
    expect(
      quote.shippingOptions.map(
        (option: {
          carrier: string
          weightKg: number
          lineItems: { key: string; cost: number }[]
        }) => [
          option.carrier,
          option.weightKg,
          option.lineItems.find((item) => item.key === "shipping")?.cost,
        ],
      ),
    ).toEqual([
      ["dhl", 7.62, 195.31],
      ["ups", 7.62, 97.75],
    ])
    expect(quote.grandTotal).toBe(quote.shippingOptions[0].grandTotal)
    expect(quote.summary.grandTotal.total).toBe(quote.grandTotal)
  },
  { timeout: 60_000 },
)

test(
  "the CLI uses panel-aware JLCPCB pricing without network lookups",
  async () => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    await writeFile(path.join(tmpDir, "board.circuit.tsx"), BOARD_SOURCE)
    const bare = "tsci quote estimate board.circuit.tsx --no-assembly"
    const cmd = `${bare} --json`
    const invalid = await runCommand(`${cmd} --pcb-panel-fee 3`)
    expect(invalid.exitCode).toBe(1)
    expect(invalid.stderr).toContain("two distinct designs")
    const panel = `${cmd} --panel-designs 3`
    const invalidCost = await runCommand(`${panel} --pcb-base-cost 0.001`)
    expect(invalidCost.exitCode).toBe(1)
    expect(invalidCost.stderr).toContain("whole cents")

    const partial = await runCommand(panel)
    expect(partial.exitCode).toBe(0)
    expect(JSON.parse(partial.stdout).summary).toMatchObject({
      partial: true,
      missingPanelFee: true,
      unconfirmedSpecialOffer: true,
    })
    const waived = await runCommand(`${panel} --pcb-panel-fee 0`)
    expect(waived.exitCode).toBe(0)
    const summary = JSON.parse(waived.stdout).summary
    expect(summary.missingPanelFee).toBeFalsy()
    expect(summary.unconfirmedSpecialOffer).toBe(true)
    expect(summary.partial).toBe(true)

    const text = await runCommand(`${bare} --panel-designs 3`)
    expect(text.exitCode).toBe(0)
    expect(text.stdout).toContain("Partial total")
    expect(text.stdout).not.toContain("Grand total")

    const priced = await runCommand(
      `${panel} --pcb-panel-fee 10 --pcb-base-cost 12`,
    )
    expect(priced.exitCode).toBe(0)
    const quote = JSON.parse(priced.stdout)
    expect(quote.order.panelDesigns).toBe(3)
    expect(quote.fabricationTotal).toBe(24.05)
    expect(quote.partial).toBeFalsy()
  },
  { timeout: 60_000 },
)

test("forward panel count independently of production and assembly counts", () => {
  const options = getJlcpcbOrderOptions({
    quantity: 10,
    assembly: true,
    assembled: 2,
    pcba: "economic",
    finish: "hasl_leaded",
    panelDesigns: 3,
    pcbPanelFee: 15.75,
    pcbBaseCost: 20.5,
    carrier: "dhl",
    shippingCost: 18.5,
  })
  expect(options).toEqual({
    quantity: 10,
    assembledQuantity: 2,
    assembly: "economic",
    surfaceFinish: "hasl_leaded",
    panelDesigns: 3,
    pcbPanelFee: 15.75,
    pcbBaseCost: 20.5,
    carrier: "dhl",
    shippingCost: 18.5,
    shippingWeightKg: undefined,
    unresolvedParts: "exclude",
  })
})
