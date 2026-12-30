import { expect, test } from "bun:test"
import { join, normalize } from "node:path"
import {
  findBoardFiles,
  findBoardFilesAsync,
} from "lib/shared/find-board-files"
import { getCliTestFixture } from "../fixtures/get-cli-test-fixture"

test("prefer a literal directory but still expand patterns without a literal match", async () => {
  const { tmpDir: projectDir } = await getCliTestFixture()
  const literal = join(projectDir, "boards[v2]", "a.circuit.json")
  const match = join(projectDir, "boards2", "b.circuit.json")
  await Bun.write(literal, "[]")
  await Bun.write(match, "[]")

  for (const find of [findBoardFiles, findBoardFilesAsync]) {
    expect(await find({ projectDir, filePaths: ["boards[v2]"] })).toEqual([
      literal,
    ])
    const matches = await find({
      projectDir,
      filePaths: ["boards[12]/*.circuit.json"],
    })
    expect(matches.map(normalize)).toEqual([match])
  }
})
