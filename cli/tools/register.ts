import type { Command } from "commander"

export const registerTools = (program: Command) => {
  program.command("tools").description("Use circuit design tools")
}
