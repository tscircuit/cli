import { expect, test } from "bun:test"
import { type AnyCircuitElement, any_circuit_element } from "circuit-json"
import { getCircuithubEstimateInput } from "lib/circuithub/estimate/circuithub-estimate-input"
import { estimateCircuithubQuote } from "lib/circuithub/estimate/estimate-circuithub-quote"
import {
  board,
  resistor,
  twoPadChip,
} from "tests/fixtures/circuithub-estimate-circuit-json"

const bomLines = (circuitJson: AnyCircuitElement[]) => {
  for (const element of circuitJson) any_circuit_element.parse(element)
  return estimateCircuithubQuote(getCircuithubEstimateInput(circuitJson), {
    quantity: 5,
  }).bomLines
}

const SIZE_0402 = { width: 1.56, height: 0.64 }
const SIZE_1206 = { width: 4.05, height: 1.75 }

test("resistors with the same value and no part number are one BOM line only in the same package", () => {
  // Two 10k resistors with no part number, a 0402 and a 1206: two lines.
  expect(
    bomLines([
      board(),
      ...resistor("R1", { footprint: "res0402", size: SIZE_0402 }),
      ...resistor("R2", { footprint: "res1206", size: SIZE_1206 }),
    ]),
  ).toBe(2)

  // Two 10k 0402s: one line.
  expect(
    bomLines([
      board(),
      ...resistor("R1", { footprint: "res0402", size: SIZE_0402 }),
      ...resistor("R2", { footprint: "res0402", size: SIZE_0402 }),
    ]),
  ).toBe(1)

  // With no footprint name, the footprint's size tells them apart, either
  // way round.
  expect(
    bomLines([
      board(),
      ...resistor("R1", { footprint: null, size: SIZE_0402 }),
      ...resistor("R2", { footprint: null, size: SIZE_1206 }),
    ]),
  ).toBe(2)
  expect(
    bomLines([
      board(),
      ...resistor("R1", { footprint: null, size: SIZE_0402 }),
      ...resistor("R2", {
        footprint: null,
        size: { width: SIZE_0402.height, height: SIZE_0402.width },
      }),
    ]),
  ).toBe(1)
})

test("equal capacitance does not make different voltage ratings interchangeable", () => {
  const capacitor = (name: string, volts?: number, mpn?: string) =>
    twoPadChip(
      {
        type: "source_component",
        source_component_id: `source_${name}`,
        name,
        ftype: "simple_capacitor",
        capacitance: 1e-7,
        max_voltage_rating: volts,
        manufacturer_part_number: mpn,
      },
      { footprint: "cap0402" },
    )

  const pair = [board(), ...capacitor("C1", 10), ...capacitor("C2", 50)]
  expect(bomLines(pair)).toBe(2)
  expect(bomLines([...pair, ...capacitor("C3", 50)])).toBe(2)
  expect(bomLines([...pair, ...capacitor("C3")])).toBe(3)

  // A known part number takes precedence even if one symbol omits the rating.
  expect(
    bomLines([
      board(),
      ...capacitor("C1", 50, "A"),
      ...capacitor("C2", undefined, "A"),
      ...capacitor("C3", 50, "B"),
    ]),
  ).toBe(2)
})

test("inductors without a part number group by inductance and current rating", () => {
  const inductor = (name: string, henries: number, amps?: number) =>
    twoPadChip(
      {
        type: "source_component",
        source_component_id: `source_${name}`,
        name,
        ftype: "simple_inductor",
        inductance: henries,
        max_current_rating: amps,
      },
      { footprint: "ind0402" },
    )

  const pair = [
    board(),
    ...inductor("L1", 1e-6, 0.2),
    ...inductor("L2", 1e-6, 0.2),
  ]
  expect(bomLines(pair)).toBe(1)
  expect(bomLines([...pair, ...inductor("L3", 4.7e-6, 0.2)])).toBe(2)
  expect(bomLines([...pair, ...inductor("L3", 1e-6, 0.4)])).toBe(2)
  expect(bomLines([...pair, ...inductor("L3", 1e-6)])).toBe(2)
})
