import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

test("transpile keeps local TypeScript imports lazy in ESM and CommonJS", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Promise.all([
    writeFile(path.join(tmpDir, "package.json"), '{"type":"module"}'),
    writeFile(
      path.join(tmpDir, "entry.ts"),
      'export const load = async () => (await import("./helper")).answer',
    ),
    writeFile(
      path.join(tmpDir, "helper.ts"),
      'console.log("helper evaluated")\nexport const answer = 42',
    ),
  ])

  const result = await runCommand("tsci transpile entry.ts")
  expect(result.stderr).toBe("")
  expect(result.exitCode).toBe(0)

  for (const loadEntry of [
    'await import("./dist/index.js")',
    'require("./dist/index.cjs")',
  ]) {
    const loaded = Bun.spawnSync(
      [
        process.execPath,
        "-e",
        `const { load } = ${loadEntry}
console.log("entry loaded")
console.log(await load())`,
      ],
      { cwd: tmpDir, stderr: "pipe" },
    )
    expect(loaded.stderr.toString()).toBe("")
    expect(loaded.exitCode).toBe(0)
    expect(loaded.stdout.toString().trim().split(/\r?\n/)).toEqual([
      "entry loaded",
      "helper evaluated",
      "42",
    ])
  }
}, 60_000)
