import { expect, test } from "bun:test"
import { type AnyCircuitElement, any_circuit_element } from "circuit-json"
import { getCircuithubEstimateInput } from "lib/circuithub/estimate/circuithub-estimate-input"
import { estimateCircuithubQuote } from "lib/circuithub/estimate/estimate-circuithub-quote"
import {
  board,
  resistor,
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
