export const partsEngineBaseUrlEnvVars = {
  jlcsearch: "TSCIRCUIT_JLCSEARCH_BASE_URL",
  digikey: "TSCIRCUIT_DIGIKEY_BASE_URL",
  mouser: "TSCIRCUIT_MOUSER_BASE_URL",
  "datasheet-api": "TSCIRCUIT_DATASHEET_API_BASE_URL",
} as const

export const getPartsEngineBaseUrl = (
  provider: keyof typeof partsEngineBaseUrlEnvVars,
  defaultBaseUrl: string,
) => {
  const environmentVariable = partsEngineBaseUrlEnvVars[provider]
  const envBaseUrl = process.env[environmentVariable]?.trim()
  const baseUrl = envBaseUrl || defaultBaseUrl.trim()
  return baseUrl.replace(/\/+$/, "")
}

export const getPartsEngineBaseUrls = () => {
  const baseUrls: Record<string, string> = {}
  for (const environmentVariable of Object.values(partsEngineBaseUrlEnvVars)) {
    const baseUrl = process.env[environmentVariable]?.trim()
    if (baseUrl) {
      baseUrls[environmentVariable] = baseUrl.replace(/\/+$/, "")
    }
  }
  return baseUrls
}
