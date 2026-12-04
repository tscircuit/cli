import { cliConfig, getSessionToken } from "lib/cli-config"
import { getRegistryApiKy } from "./get-ky"
import type { EndpointResponse } from "./endpoint-types"

export type Account = EndpointResponse["accounts/get"]["account"]

export type FetchAccountResult =
  | { status: "ok"; account: Account }
  | { status: "skipped" }
  | { status: "unauthenticated" }
  | { status: "error"; error: unknown }

export type FetchAccountOptions = {
  throwOnError?: boolean
}

export const fetchAccountResult = async (): Promise<FetchAccountResult> => {
  if (process.env.TSCI_SKIP_ACCOUNT_FETCH === "true") {
    return { status: "skipped" }
  }

  const sessionToken = getSessionToken()
  if (!sessionToken) {
    return { status: "unauthenticated" }
  }

  try {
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
    const account = response?.account
    if (
      !account ||
      typeof account !== "object" ||
      Array.isArray(account) ||
      typeof account.account_id !== "string" ||
      account.account_id.trim() === ""
    ) {
      throw new Error(
        "Registry returned an invalid account response (missing account_id).",
      )
    }
    if (
      account.tscircuit_handle !== undefined &&
      account.tscircuit_handle !== null &&
      typeof account.tscircuit_handle !== "string"
    ) {
      throw new Error(
        "Registry returned an invalid account response (tscircuit_handle must be a string).",
      )
    }
    return { status: "ok", account }
  } catch (error) {
    return { status: "error", error }
  }
}

export const fetchAccount = async (
  options?: FetchAccountOptions,
): Promise<Account | null> => {
  const result = await fetchAccountResult()
  if (result.status === "ok") {
    return result.account
  }
  if (result.status === "error" && options?.throwOnError) {
    throw result.error
  }
  return null
}
