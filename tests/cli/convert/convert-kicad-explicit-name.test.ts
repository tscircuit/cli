import { expect, test } from "bun:test"
import { writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const footprint = `(footprint "Example"
  (version 20240108)
  (generator pcbnew)
  (layer "F.Cu")
  (pad "1" smd rect (at -0.75 0) (size 0.6 0.8) (layers "F.Cu" "F.Paste" "F.Mask"))
  (pad "2" smd rect (at 0.75 0) (size 0.6 0.8) (layers "F.Cu" "F.Paste" "F.Mask"))
)`

test.each(["My-Part", "class", "await"])(
  "convert rejects an invalid explicit TSX export name %s",
  async (name) => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    await writeFile(path.join(tmpDir, "Example.kicad_mod"), footprint)

    const result = await runCommand(
      `tsci convert Example.kicad_mod --name ${name}`,
    )
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(
      "--name must be a valid TSX export identifier",
    )
    expect(await Bun.file(path.join(tmpDir, `${name}.tsx`)).exists()).toBe(
      false,
    )
  },
)

test.each(["ΩPart", "type"])(
  "convert preserves the valid explicit TSX export name %s",
  async (name) => {
    const { tmpDir, runCommand } = await getCliTestFixture()
    await writeFile(path.join(tmpDir, "Example.kicad_mod"), footprint)

    const result = await runCommand(
      `tsci convert Example.kicad_mod --name ${name}`,
    )
    expect(result.stderr).toBe("")
    expect(result.exitCode).toBe(0)
    const output = await Bun.file(path.join(tmpDir, `${name}.tsx`)).text()
    expect(output).toContain(`export const ${name}`)
    expect(() =>
      new Bun.Transpiler({ loader: "tsx" }).transformSync(output),
    ).not.toThrow()
  },
)
