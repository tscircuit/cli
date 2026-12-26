import { expect, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

test("the Bun matrix includes .ts and .tsx tests exactly once outside tests/windows", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "tsci-plan-"))
  try {
    const included = [
      "tests/cli/build/entry.test.ts",
      "tests/cli/build/component.test.tsx",
      "tests/shared/render.test.tsx",
      "tests/top-level.test.tsx",
    ]
    for (const file of [
      ...included,
      "tests/windows/platform.test.ts",
      "tests/windows/component.test.tsx",
      "tests/cli/build/component.fixture.tsx",
    ]) {
      await Bun.write(path.join(cwd, file), "// fixture\n")
    }

    const run = Bun.spawnSync(
      [process.execPath, path.resolve("scripts/generate-test-plan.ts")],
      { cwd },
    )
    expect(run.exitCode).toBe(0)
    const plans = await Promise.all(
      [1, 2, 3, 4, 5].map((node) =>
        readFile(
          path.join(cwd, `.github/test-plans/node${node}-testplan.txt`),
          "utf8",
        ),
      ),
    )
    const files = plans.flatMap((plan) => plan.split("\n").filter(Boolean))
    expect(files.sort()).toEqual(included.sort())
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
})
