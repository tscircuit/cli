import { expect, test } from "bun:test"
import { isCircuitJsonFile } from "lib/shared/is-circuit-json-file"

test.each([
  "circuit.json",
  "CIRCUIT.JSON",
  "./circuit.json",
  "dist/circuit.json",
  "dist\\circuit.json",
  "board.circuit.json",
])("recognizes prebuilt board data at %s", (filePath) => {
  expect(isCircuitJsonFile(filePath)).toBe(true)
})

test.each(["notcircuit.json", "board.json", "circuit.json.tsx"])(
  "does not treat %s as prebuilt board data",
  (filePath) => {
    expect(isCircuitJsonFile(filePath)).toBe(false)
  },
)
