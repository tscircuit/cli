import { expect, test } from "bun:test"
import { type AnyCircuitElement, any_circuit_element } from "circuit-json"
import { getCircuithubEstimateInput } from "lib/circuithub/estimate/circuithub-estimate-input"
import { estimateCircuithubQuote } from "lib/circuithub/estimate/estimate-circuithub-quote"
import {
  board,
  mountingHole,
  pinHeader,
  resistor,
} from "tests/fixtures/circuithub-estimate-circuit-json"

test("a through-hole part with no part number is priced, and a mounting hole is not", () => {
  const circuitJson: AnyCircuitElement[] = [
    board(),
    ...resistor("R1", { manufacturerPartNumber: "RC0402FR-0710KL" }),
    // A generic pin header: plated holes only, no part number.
    ...pinHeader("J1", 4),
    // A footprint that is only an unplated hole.
    ...mountingHole("H1"),
  ]
  for (const element of circuitJson) any_circuit_element.parse(element)

  const input = getCircuithubEstimateInput(circuitJson)
  expect(input.parts.map((part) => part.ref)).toEqual(["R1", "J1"])
  expect(input.parts.find((part) => part.ref === "J1")).toMatchObject({
    ftype: "simple_pin_header",
    throughHole: true,
    padCount: 4,
  })

  const estimate = estimateCircuithubQuote(input, { quantity: 5 })
  expect(estimate.placements).toBe(2)
  expect(estimate.bomLines).toBe(2)
  // Through-hole parts don't qualify for Grid Proto.
  expect(estimate.gridProto).toEqual({
    eligible: false,
    reasons: ["through-hole or hybrid parts: J1"],
  })
})
