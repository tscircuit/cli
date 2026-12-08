import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"
import { join } from "node:path"

test("power-design creates no files when no reference circuit matches", async () => {
  // Files
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture)
  await Bun.write(join(fixture.tmpDir, "README.md"), "# My project\n")

  // Command
  const command =
    "tsci tools power-design --vin-min 10 --vin-max 14 --vout 12 --load 0.5"
  const result = await fixture.runCommand(command)

  // Output
  expect(`Exit code: ${result.exitCode}

stdout:
${result.stdout}
stderr:
${result.stderr}
files:
${await getProjectFileSnapshot(fixture.tmpDir)}`).toMatchInlineSnapshot(`
  "Exit code: 0

  stdout:
  No matching published reference circuits. No files created.

  stderr:

  files:
  --- README.md ---
  # My project
  "
`)
}, 20_000)
