import { InvalidArgumentError } from "commander"

export const parseSimulationFile =
  (...savedExtensions: string[]) =>
  (file: string) => {
    const extensions = [".tsx", ".ts", ".jsx", ".js", ...savedExtensions]
    if (!extensions.some((extension) => file.endsWith(extension))) {
      throw new InvalidArgumentError(`Expected one of ${extensions.join(", ")}`)
    }
    return file
  }
