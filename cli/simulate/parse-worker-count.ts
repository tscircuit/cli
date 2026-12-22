import { InvalidArgumentError } from "commander"

export const parseWorkerCount = (value: string) => {
  const count = Number(value)
  const onlyDigits = [...value].every((char) => char >= "0" && char <= "9")
  if (!onlyDigits || !Number.isSafeInteger(count) || count < 1) {
    throw new InvalidArgumentError("Expected a positive safe integer")
  }
  return count
}
