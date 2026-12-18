import { InvalidArgumentError } from "commander"

export const parseSimulationFile =
  (...extensions: string[]) =>
  (file: string) => {
    if (!extensions.some((extension) => file.endsWith(extension))) {
      throw new InvalidArgumentError(`Expected one of ${extensions.join(", ")}`)
    }
    return file
  }
