import { expect, test } from "bun:test"
import { type PcbBoard, any_circuit_element } from "circuit-json"
import { getCircuithubEstimateInput } from "lib/circuithub/estimate/circuithub-estimate-input"
import { estimateCircuithubQuote } from "lib/circuithub/estimate/estimate-circuithub-quote"
import { board } from "tests/fixtures/circuithub-estimate-circuit-json"

const quote = (pcb: PcbBoard) =>
  estimateCircuithubQuote(getCircuithubEstimateInput([pcb]), { quantity: 5 })

test("a board with no size must not produce a CircuitHub price", () => {
  const pcb = { ...board(), width: undefined, height: undefined }
  // A board can pass the Circuit JSON schema without any sizing information.
  any_circuit_element.parse(pcb)
  expect(() => quote(pcb)).toThrow(/board dimensions/i)
})

test("CircuitHub needs a positive, finite extent on both axes", () => {
  for (const pcb of [
    { ...board(), height: 0 },
    { ...board(), width: -5 },
    { ...board(), height: Number.NaN },
    { ...board(), width: Number.POSITIVE_INFINITY },
    { ...board(), width: undefined, outline: [] },
    {
      ...board(),
      width: undefined,
      outline: [
        { x: 3, y: -5 },
        { x: 3, y: 10 },
      ],
    },
  ]) {
    expect(() => quote(pcb)).toThrow(/board dimensions/i)
  }
})

test("a translated outline and the same explicit dimensions give the same offers", () => {
  const pcb = { ...board(), width: undefined, height: undefined }
  pcb.outline = [
    { x: -7, y: -2 },
    { x: 23, y: -2 },
    { x: 23, y: 18 },
    { x: -7, y: 18 },
  ]
  any_circuit_element.parse(pcb)
  expect(quote(pcb)).toEqual(quote(board()))
})
