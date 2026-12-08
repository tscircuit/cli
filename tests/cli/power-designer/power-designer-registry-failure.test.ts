import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"

test("power-designer reports a registry outage as a failure", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture({
    preload: resolve("tests/fixtures/power-reference-api-preload.ts"),
  })
  await writeFile(
    join(tmpDir, "power-reference-fixture.json"),
    JSON.stringify({ unavailable: true }),
  )
  const result = await runCommand(
    "tsci power-designer --vin-min 4 --vin-max 12 --vout 3.3 --load 1 --json",
  )
  expect(result.exitCode).toBe(1)
  expect(result.stdout).toBe("")
  const { error } = JSON.parse(result.stderr)
  expect(error.error_code).toBe("registry_unavailable")
  expect(error.message).toContain("Registry unavailable")
}, 20_000)
