import { expect, test } from "bun:test"
import {
  linkSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"
import { temporaryDirectoryTask } from "tempy"
import {
  getPackageRelativePath,
  resolveCloneFile,
  writeCloneFile,
} from "cli/clone/clone-path"

test("registry paths are relative to the package root", () => {
  expect(getPackageRelativePath("src/board.tsx")).toBe("src/board.tsx")
  expect(getPackageRelativePath("/dist/circuit.json")).toBe("dist/circuit.json")
  expect(getPackageRelativePath("./assets//board.step")).toBe(
    "assets/board.step",
  )
  expect(getPackageRelativePath(".npmrc")).toBe(".npmrc")
  expect(getPackageRelativePath("..draft/board.tsx")).toBe("..draft/board.tsx")
})

test.each([
  "",
  "/",
  ".",
  "..",
  "../board.tsx",
  "/../board.tsx",
  "src/../board.tsx",
  "src\\..\\board.tsx",
  "C:/board.tsx",
  "C:board.tsx",
  "//server/share/board.tsx",
  "\\\\server\\share\\board.tsx",
  "src/.. /board.tsx",
  "NUL.txt",
  "file\0name",
])("rejects invalid registry path %j", (filePath) => {
  expect(getPackageRelativePath(filePath)).toBeNull()
})

test("merge destinations must use real directories and regular, unshared files", async () => {
  await temporaryDirectoryTask((dir) => {
    const root = join(dir, "project")
    const assets = join(root, "assets")
    mkdirSync(assets, { recursive: true })
    const board = join(assets, "board.tsx")
    writeFileSync(board, "original")
    expect(resolveCloneFile(root, "assets/board.tsx")).toBe(board)
    expect(resolveCloneFile(root, "new/nested/board.tsx")).toBe(
      join(root, "new/nested/board.tsx"),
    )
    const bytes = Buffer.from([0, 255, 128])
    writeCloneFile(root, "assets/board.tsx", bytes)
    expect(readFileSync(board)).toEqual(bytes)

    symlinkSync(root, join(dir, "linked-root"), "junction")
    symlinkSync(assets, join(root, "linked-assets"), "junction")
    symlinkSync(board, join(root, "linked-file"), "file")
    symlinkSync(join(assets, "missing"), join(root, "dangling"), "file")
    linkSync(board, join(root, "hard-link"))

    expect(resolveCloneFile(join(dir, "linked-root"), "new.txt")).toBeNull()
    expect(resolveCloneFile(root, "linked-assets/new.txt")).toBeNull()
    expect(resolveCloneFile(root, "linked-file")).toBeNull()
    expect(resolveCloneFile(root, "dangling")).toBeNull()
    expect(resolveCloneFile(root, "hard-link")).toBeNull()
    expect(() => writeCloneFile(root, "assets/board.tsx", "modified")).toThrow(
      "Unsafe clone destination",
    )
    expect(readFileSync(board)).toEqual(bytes)
  })
})
