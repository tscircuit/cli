import { cliConfig, getSessionToken } from "lib/cli-config"
import type { EndpointResponse } from "./endpoint-types"
import { getRegistryApiKy } from "./get-ky"

export type Account = EndpointResponse["accounts/get"]["account"]

export type FetchAccountOptions = {
  sessionToken?: string
  throwOnError?: boolean
}

const extractAccountFromResponse = (response: unknown): Account => {
  if (!response || typeof response !== "object" || Array.isArray(response)) {
    throw new Error(
      "Invalid response from registry API: missing account details",
    )
  }

  const account = (response as { account?: unknown }).account
  if (account && typeof account === "object" && !Array.isArray(account)) {
    return account as Account
  }

  const apiError = (response as { error?: unknown }).error
  if (apiError && typeof apiError === "object" && !Array.isArray(apiError)) {
    const { error_code, message } = apiError as {
      error_code?: unknown
      message?: unknown
    }
    const parts = [error_code, message].filter(
      (part): part is string => typeof part === "string" && part.length > 0,
    )
    if (parts.length > 0) {
      throw new Error(`Invalid response from registry API: ${parts.join(": ")}`)
    }
  }

  throw new Error("Invalid response from registry API: missing account details")
}

export const fetchAccount = async (
  options?: FetchAccountOptions,
): Promise<Account | null> => {
  if (process.env.TSCI_SKIP_ACCOUNT_FETCH === "true") return null

  const sessionToken = options?.sessionToken ?? getSessionToken()
  if (!sessionToken) return null

  const accountId =
    process.env.TSCIRCUIT_TOKEN ||
    (options?.sessionToken &&
      options.sessionToken !== cliConfig.get("sessionToken"))
      ? undefined
      : cliConfig.get("accountId")

  try {
    const ky = getRegistryApiKy({ sessionToken })
    const response = await ky
      .post<EndpointResponse["accounts/get"]>("accounts/get", {
        json: {
          account_id: accountId,
        },
      })
      .json()
    return extractAccountFromResponse(response)
  } catch (error) {
    if (options?.throwOnError) {
      throw error
    }
    return null
  }
}
