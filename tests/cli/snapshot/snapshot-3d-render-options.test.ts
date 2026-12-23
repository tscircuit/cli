import { expect, test } from "bun:test"
import { readFile, symlink } from "node:fs/promises"
import { join, resolve } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const board = `export default () => <board width="20mm" height="5mm" />`

test("3D snapshot dimensions are forwarded to parallel workers", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(join(tmpDir, "package.json"), "{}")
  await symlink(
    resolve("node_modules"),
    join(tmpDir, "node_modules"),
    "junction",
  )
  await Bun.write(join(tmpDir, "one.board.tsx"), board)
  await Bun.write(join(tmpDir, "two.board.tsx"), board)
  const result = await runCommand(
    "tsci snapshot --update --width 1200 --height 400 --concurrency 2",
  )
  expect(result.exitCode).toBe(0)

  for (const name of ["one", "two"]) {
    const png = await readFile(
      join(tmpDir, "__snapshots__", `${name}.board-3d.snap.png`),
    )
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a")
    expect(png.readUInt32BE(16)).toBe(1200)
    expect(png.readUInt32BE(20)).toBe(400)
  }
}, 60_000)

test("3D snapshot rejects nonpositive dimensions", async () => {
  const { runCommand } = await getCliTestFixture()
  const result = await runCommand("tsci snapshot --width 0")
  expect(result.exitCode).not.toBe(0)
  expect(result.stderr).toContain("Expected a positive integer")
})

test("serial 3D snapshot keeps default height when only width is supplied", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(join(tmpDir, "wide.board.tsx"), board)
  const result = await runCommand(
    "tsci snapshot --update --width 1200 --supersampling 2 --zoom 1.25",
  )
  expect(result.exitCode).toBe(0)
  const png = await readFile(
    join(tmpDir, "__snapshots__", "wide.board-3d.snap.png"),
  )
  expect(png.readUInt32BE(16)).toBe(1200)
  expect(png.readUInt32BE(20)).toBe(600)
}, 60_000)
