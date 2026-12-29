import { expect, mock, test } from "bun:test"
import { registerDev } from "cli/dev/register"
import { Command } from "commander"

const setupDevCommand = () => {
  const program = new Command()
  registerDev(program)
  const dev = program.commands.find((command) => command.name() === "dev")!
  const action = mock(() => {})
  dev
    .exitOverride()
    .configureOutput({ writeErr: () => {} })
    .action(action)
  return { program, dev, action }
}

test.each([
  { args: [], port: 3020 },
  { args: ["--port", "1"], port: 1 },
  { args: ["--port", "65535"], port: 65535 },
  { args: ["-p", "03020"], port: 3020 },
])("dev accepts a valid port with arguments $args", ({ args, port }) => {
  const { program, dev, action } = setupDevCommand()
  program.parse(["dev", ...args], { from: "user" })
  expect(dev.opts().port).toBe(port)
  expect(action).toHaveBeenCalledTimes(1)
})

test.each([
  "abc",
  "3020abc",
  "0",
  "65536",
  "99999",
  "-1",
  "1.5",
  "1e3",
  "0x50",
  "+1",
  " 3020",
  "3020\n",
  "",
])("dev rejects an invalid port %j before starting", async (value) => {
  const { program, action } = setupDevCommand()
  await expect(
    program.parseAsync(["dev", "--port", value], { from: "user" }),
  ).rejects.toMatchObject({
    code: "commander.invalidArgument",
    exitCode: 1,
    message: expect.stringContaining(
      "Port must be an integer between 1 and 65535",
    ),
  })
  expect(action).not.toHaveBeenCalled()
})
