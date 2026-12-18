import { expect, test } from "bun:test"
import { registerBuild } from "cli/build/register"
import { registerSnapshot } from "cli/snapshot/register"
import { Command } from "commander"

for (const [name, register] of [
  ["build", registerBuild],
  ["snapshot", registerSnapshot],
] as const) {
  const parse = async (args: string[]) => {
    const program = new Command()
    register(program)
    const command = program.commands.find((cmd) => cmd.name() === name)!
    command
      .exitOverride()
      .configureOutput({ writeErr: () => {} })
      .action(() => {})
    await program.parseAsync([name, ...args], { from: "user" })
    return command.opts().concurrency
  }

  test.each(["two", "2files", "1.5", "0", "-1", "9007199254740992", ""])(
    `${name} rejects invalid --concurrency %s before running`,
    async (value) => {
      await expect(parse(["--concurrency", value])).rejects.toMatchObject({
        code: "commander.invalidArgument",
      })
    },
  )

  test(`${name} keeps the default and accepts positive file counts`, async () => {
    expect(await parse([])).toBe("1")
    expect(await parse(["--concurrency", "3"])).toBe("3")
  })
}
