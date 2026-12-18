import { InvalidArgumentError } from "commander"

export const parseFileConcurrency = (value: string) => {
  const count = Number(value)
  if (
    !/^\d+$/.test(value.trim()) ||
    !Number.isSafeInteger(count) ||
    count < 1
  ) {
    throw new InvalidArgumentError("Expected a positive integer file count")
  }
  return String(count)
}
