import { expect, test } from "bun:test"
import { addReferenceCircuit } from "tests/fixtures/add-reference-circuit"
import { getCliTestFixture } from "tests/fixtures/get-cli-test-fixture"
import { getProjectFileSnapshot } from "tests/fixtures/get-project-file-snapshot"
import { join } from "node:path"

test("power-design preserves an existing output directory", async () => {
  // Files
  const fixture = await getCliTestFixture()
  await addReferenceCircuit(fixture)
  await Bun.write(
    join(fixture.tmpDir, "power-designs/notes.txt"),
    "Keep my work.\n",
  )

  // Command
  const command =
    "tsci tools power-design --vin-min 10 --vin-max 14 --vout 3.3 --load 0.5"
  const result = await fixture.runCommand(command)

  // Output
  expect(`Exit code: ${result.exitCode}

stdout:
${result.stdout}
stderr:
${result.stderr}
files:
${await getProjectFileSnapshot(fixture.tmpDir)}`).toMatchInlineSnapshot(`
  "Exit code: 1

  stdout:

  stderr:
  Destination already exists: power-designs. Choose another --output directory.

  files:
  --- power-designs/notes.txt ---
  Keep my work.
  "
`)
}, 20_000)
