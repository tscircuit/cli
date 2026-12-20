import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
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
      `"Shipping and taxes assume delivery to the United States with duties paid. Freight excludes the separately listed checkout duties, taxes and fees. Taxes are estimates: 35% import charges (historical assumption, not a universal tariff) and 8.625% sales tax (historical address; set the rate for your delivery address). Other destinations are not modelled."`,
    )
    expect(summary).toMatchInlineSnapshot(`
      "Total                   Per board
        PCB fabrication, 10 boards                               $7.05                 $0.71 / PCB
        Additional fees (1)                                      $0.20                 $0.02 / PCB
        Shipping, UPS Express Saver (DDP) (0.164kg)             $20.00                 $2.00 / PCB
        Import duties and taxes (35% of merchandise)             $2.54                 $0.25 / PCB
        Duty and tax disbursement fee                            $4.44                 $0.44 / PCB
        Sales tax (8.625% of merchandise)                        $0.63                 $0.06 / PCB
        ------------------------------------------------------------------------------------------
        Grand total                                             $34.86                 $3.49 / PCB
                                              (range $28.83 to $40.88)"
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
  "tsci quote estimate uses confirmed checkout tax/fee totals without adding taxes twice",
  async () => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    await writeFile(path.join(tmpDir, "board.circuit.tsx"), BOARD_SOURCE)
    for (const taxes of [0, 210]) {
      const { stdout, exitCode } = await runCommand(
        `tsci quote estimate board.circuit.tsx --no-assembly --quantity 200 --carrier ups --shipping-cost 150 --taxes-and-fees-cost ${taxes} --weight 3 --json`,
      )
      expect(exitCode).toBe(0)
      const quote = JSON.parse(stdout)
      const ups = quote.shippingOptions.find(
        (o: { carrier: string }) => o.carrier === "ups",
      )
      expect(ups.weightKg).toBe(3)
      expect(
        ups.lineItems.map((i: { key: string; cost: number }) => [
          i.key,
          i.cost,
        ]),
      ).toEqual([
        ["shipping", 150],
        ["taxes_and_fees", taxes],
      ])
      expect(quote.grandTotal).toBeCloseTo(quote.total + 150 + taxes, 2)
      expect(
        quote.summary.rows.map((r: { key: string }) => r.key),
      ).not.toContain("import_taxes")
      const dhl = quote.shippingOptions.find(
        (o: { carrier: string }) => o.carrier === "dhl",
      )
      expect(dhl.lineItems.map((i: { key: string }) => i.key)).toContain(
        "import_taxes",
      )
    }
  },
  { timeout: 60_000 },
)

test(
  "tsci quote estimate passes US address and import rate overrides",
  async () => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    await writeFile(path.join(tmpDir, "board.circuit.tsx"), BOARD_SOURCE)
    const { stdout, exitCode } = await runCommand(
      "tsci quote estimate board.circuit.tsx --no-assembly --import-tax-rate 0.2 --sales-tax-rate 0.05 --json",
    )
    expect(exitCode).toBe(0)
    expect(JSON.parse(stdout).destination).toMatchObject({
      importTaxRate: 0.2,
      salesTaxRate: 0.05,
      isDefaultSalesTaxRate: false,
    })
  },
  { timeout: 60_000 },
)

test(
  "tsci quote estimate rejects invalid checkout charges and rates before loading a file",
  async () => {
    const { runCommand } = await getCliTestFixture()
    for (const flag of [
      "--taxes-and-fees-cost -1",
      "--import-tax-rate NaN",
      "--sales-tax-rate Infinity",
    ]) {
      const { stderr, exitCode } = await runCommand(
        `tsci quote estimate ${flag}`,
      )
      expect(exitCode).toBe(1)
      expect(stderr).toContain("must be a number of at least 0")
    }
  },
  { timeout: 60_000 },
)

test(
  "tsci quote estimate scales the weight of 100 assembled small boards by area",
  async () => {
    const { tmpDir, runCommand } = await getCliTestFixture({
      preload: path.resolve("tests/fixtures/preload-jlcpcb-quote-fetch.ts"),
    })
    // A fake one-part catalog keeps the real CLI/Gerber/quantity path offline.
    await writeFile(
      path.join(tmpDir, "small.circuit.tsx"),
      `export default () => <board width="42.3mm" height="42.32mm" layers={4}><resistor name="R1" resistance="10k" footprint="0402" supplierPartNumbers={{ jlcpcb: ["C25744"] }} /></board>`,
    )
    const { stdout, exitCode } = await runCommand(
      "tsci quote estimate small.circuit.tsx --quantity 100 --assembled 100 --json",
    )
    expect(exitCode).toBe(0)
    const quote = JSON.parse(stdout)
    expect(quote.order.assembledQuantity).toBe(100)
    expect(quote.shippingOptions[0].weightKg).toBeLessThan(3)
    expect(quote.shippingOptions[0].lineItems[0].cost).toBeLessThan(120)
    expect(quote.warnings.join(" ")).toContain(
      "bulk rate tiers are unavailable",
    )
  },
  { timeout: 60_000 },
)
