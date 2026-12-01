import { expect, test } from "bun:test"
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { renderGLTFToPNGFromGLB } from "poppygl"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const circuitCode = `
export default () => (
  <board width="10mm" height="10mm">
    <capacitor
      name="C1"
      capacitance="100nF"
      footprint="0402"
      cadModel={{ stepUrl: "./libraries/model.step" }}
    />
  </board>
)`

test(
  "export glb resolves relative model URLs from circuit subdirectory",
  async () => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    const subDir = path.join(tmpDir, "subdir")
    await mkdir(path.join(subDir, "libraries"), { recursive: true })
    await copyFile(
      path.join(import.meta.dir, "../assets/SW_Push_1P1T_NO_CK_KMR2.step"),
      path.join(subDir, "libraries/model.step"),
    )
    await writeFile(path.join(subDir, "board.tsx"), circuitCode)

    const { stderr } = await runCommand(
      "tsci export subdir/board.tsx -f glb -o out.glb",
    )

    expect(stderr).not.toMatch(/Failed to load STEP from/i)
    const glb = await readFile(path.join(subDir, "out.glb"))
    expect(glb.subarray(0, 4).toString("ascii")).toBe("glTF")
    const png = await renderGLTFToPNGFromGLB(glb, {
      camPos: [9, 15, -10],
      lookAt: [0, 0, 0],
      fov: 50,
      width: 160,
      height: 120,
    })
    expect(Buffer.from(png).subarray(0, 4)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    )
  },
  { timeout: 60000 },
)
