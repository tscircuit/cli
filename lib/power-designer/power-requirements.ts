export type PowerRequirements = {
  inputMinVolts: number
  inputMaxVolts: number
  outputVolts: number
  maxLoadAmps: number
}

export function validatePowerRequirements(requirements: PowerRequirements) {
  if (
    [
      requirements.inputMinVolts,
      requirements.inputMaxVolts,
      requirements.outputVolts,
      requirements.maxLoadAmps,
    ].some((quantity) => !Number.isFinite(quantity) || quantity <= 0)
  )
    return "Input voltages, output voltage and load must be positive finite numbers."
  if (requirements.inputMinVolts > requirements.inputMaxVolts)
    return "Input minimum must be less than or equal to input maximum."
  return null
}

export function readPowerRequirements(published: PowerRequirements) {
  const requirements = {
    inputMinVolts: published.inputMinVolts,
    inputMaxVolts: published.inputMaxVolts,
    outputVolts: published.outputVolts,
    maxLoadAmps: published.maxLoadAmps,
  }
  if (
    Object.values(requirements).some((quantity) => typeof quantity !== "number")
  )
    throw new Error("Published electrical limits must be numbers")
  const error = validatePowerRequirements(requirements)
  if (error) throw new Error(error)
  return requirements
}
