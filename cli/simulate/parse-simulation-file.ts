import { InvalidArgumentError } from "commander"

export const parseSimulationFile = (file: string) => {
  if (!file.endsWith(".tsx")) {
    throw new InvalidArgumentError("Expected a .tsx source file")
  }
  return file
}
