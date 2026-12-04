import type { Command } from "commander"
import { cliConfig, getSessionToken } from "lib/cli-config"
import { fetchAccountResult } from "lib/registry-api/fetch-account"
import kleur from "kleur"

const formatDate = (date: string | undefined): string | null => {
  if (!date) return null
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export const registerAuthWhoami = (program: Command) => {
  program.commands
    .find((c) => c.name() === "auth")!
    .command("whoami")
    .description("Show information about the current authenticated user")
    .action(async () => {
      if (!getSessionToken()) {
        console.log(kleur.yellow("You need to log in to access this."))
        return
      }

      const usingEnvToken = Boolean(process.env.TSCIRCUIT_TOKEN)
      const accountResult = await fetchAccountResult()

      if (accountResult.status === "error") {
        const errorMessage =
          accountResult.error instanceof Error
            ? accountResult.error.message
            : String(accountResult.error)
        console.error(
          kleur.red(`Could not fetch account details: ${errorMessage}`),
        )
        process.exitCode = 1
        return
      }

      const account =
        accountResult.status === "ok" ? accountResult.account : null
      const cachedAccountId = usingEnvToken
        ? undefined
        : cliConfig.get("accountId")
      const cachedSessionId = usingEnvToken
        ? undefined
        : cliConfig.get("sessionId")
      const cachedHandle = usingEnvToken
        ? undefined
        : cliConfig.get("tscircuitHandle")

      console.log(kleur.bold().green("\nLogged in user:\n"))
      console.log(
        `  ${kleur.cyan("TscHandle:")}    @${kleur.white((account ? account.tscircuit_handle : cachedHandle) ?? kleur.dim("(not set)"))}`,
      )
      console.log(
        `  ${kleur.cyan("Account ID:")}   ${kleur.white(account?.account_id ?? cachedAccountId ?? kleur.dim("(unknown)"))}`,
      )
      console.log(
        `  ${kleur.cyan("Email:")}        ${kleur.white(account?.email ?? kleur.dim("(unknown)"))}`,
      )
      console.log(
        `  ${kleur.cyan("Session ID:")}   ${kleur.white(cachedSessionId ?? kleur.dim("(unknown)"))}`,
      )
      console.log(
        `  ${kleur.cyan("Personal Org:")} ${kleur.white(account?.personal_org_id ?? kleur.dim("(unknown)"))}`,
      )
      const createdAt = formatDate(account?.created_at)
      console.log(
        `  ${kleur.cyan("Created:")}      ${createdAt ? kleur.white(createdAt) : kleur.dim("(unknown)")}`,
      )
      console.log()
    })
}
