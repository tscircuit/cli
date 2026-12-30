import { cliConfig, getSessionToken } from "lib/cli-config"
import { getRegistryApiKy } from "./get-ky"
import type { EndpointResponse } from "./endpoint-types"

export type Account = EndpointResponse["accounts/get"]["account"]

export const fetchAccount = async (): Promise<Account | null> => {
  if (process.env.TSCI_SKIP_ACCOUNT_FETCH === "true") return null

  const sessionToken = getSessionToken()
  if (!sessionToken) return null

  const ky = getRegistryApiKy({ sessionToken })
  const response = await ky
    .post<EndpointResponse["accounts/get"]>("accounts/get", {
      json: {
        account_id: process.env.TSCIRCUIT_TOKEN
          ? undefined
          : cliConfig.get("accountId"),
      },
    })
    .json()

  if (!response || typeof response !== "object" || !response.account) {
    throw new Error(
      "Malformed response from registry /accounts/get: missing account payload",
    )
  }

  return response.account
}
