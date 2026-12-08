import { expect, test } from "bun:test"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("power-designer reports invalid requirements and active discovery options as input errors", async () => {
  const { runCommand } = await getCliTestFixture()
  const requirements = await runCommand(
    "tsci power-designer --vin-min 13 --vin-max 12 --vout 3.3 --load 1 --json",
  )
  expect(requirements.exitCode).toBe(2)
  expect(requirements.stdout).toBe("")
  expect(JSON.parse(requirements.stderr)).toEqual({
    error: {
      error_code: "invalid_requirements",
      message: "Input minimum must be less than or equal to input maximum.",
    },
  })

  const query = await runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1 --query= --json",
  )
  expect(query.exitCode).toBe(2)
  expect(query.stdout).toBe("")
  expect(JSON.parse(query.stderr)).toEqual({
    error: {
      error_code: "invalid_options",
      message: "Registry search query must not be empty.",
    },
  })

  const chip = await runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1 --chip= --json",
  )
  expect(chip.exitCode).toBe(2)
  expect(chip.stdout).toBe("")
  expect(JSON.parse(chip.stderr)).toEqual({
    error: {
      error_code: "invalid_options",
      message: "Chip name must not be empty.",
    },
  })
}, 20_000)
