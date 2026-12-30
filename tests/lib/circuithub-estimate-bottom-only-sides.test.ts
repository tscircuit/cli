import { expect, test } from "bun:test"
import { type AnyCircuitElement, any_circuit_element } from "circuit-json"
import { getCircuithubEstimateInput } from "lib/circuithub/estimate/circuithub-estimate-input"
import { estimateCircuithubQuote } from "lib/circuithub/estimate/estimate-circuithub-quote"
import {
  board,
  resistor,
} from "tests/fixtures/circuithub-estimate-circuit-json"

const estimate = (circuitJson: AnyCircuitElement[]) => {
  for (const element of circuitJson) any_circuit_element.parse(element)
  return estimateCircuithubQuote(getCircuithubEstimateInput(circuitJson), {
    quantity: 10,
  })
}

test("a board assembled only on the bottom is charged for one side", () => {
  const bottomOnly = estimate([
    board(),
    ...resistor("R1", { side: "bottom", manufacturerPartNumber: "R-A" }),
    ...resistor("R2", { side: "bottom", manufacturerPartNumber: "R-B" }),
  ])
  const topOnly = estimate([
    board(),
    ...resistor("R1", { side: "top", manufacturerPartNumber: "R-A" }),
    ...resistor("R2", { side: "top", manufacturerPartNumber: "R-B" }),
  ])
  const bothSides = estimate([
    board(),
    ...resistor("R1", { side: "top", manufacturerPartNumber: "R-A" }),
    ...resistor("R2", { side: "bottom", manufacturerPartNumber: "R-B" }),
  ])

  expect(bottomOnly.sides).toBe(1)
  expect(topOnly.sides).toBe(1)
  expect(bothSides.sides).toBe(2)
  // The same parts on one side cost the same, whichever side it is.
  expect(bottomOnly.offers.map((offer) => offer.assembly)).toEqual(
    topOnly.offers.map((offer) => offer.assembly),
  )
  // Only a board with parts on both sides pays for the second side.
  for (const [index, offer] of bothSides.offers.entries()) {
    expect(offer.assembly).toBeGreaterThan(bottomOnly.offers[index]!.assembly)
  }
})
