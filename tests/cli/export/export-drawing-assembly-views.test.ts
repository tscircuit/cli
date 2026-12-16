import { expect, test } from "bun:test"
import { symlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"

const deviceCode = `
import { assembly } from "tscircuit"

export default () => (
  <assembly.device name="GADGET">
    <board name="B1" width="12mm" height="8mm">
      <resistor name="R1" resistance="1k" footprint="1206" />
    </board>
    <assembly.part
      name="COVER"
      cadModel={{
        jscad: { type: "cuboid", size: [12, 8, 1] },
        positionOffset: { x: 0, y: 0, z: 3 },
      }}
    />
    <assembly.explosion.stage name="lift-cover">
      <assembly.explosion.move targetRefs="COVER" offZ={10} />
    </assembly.explosion.stage>
    <assembly.drawing.stage name="no-cover" boardRefs={[".B1"]} partRefs={[".R1"]} />

    <assembly.drawing.page name="part-label" width={100} height={70}>
      <assembly.drawing.partview
        displayName="BOARD WITH A LABEL"
        partRef=".B1"
        direction="z+"
        width={80}
        height={50}
      >
        <assembly.drawing.partlabel
          text="R1"
          partRefs={[".R1"]}
          anchor={{ x: 0, y: 0, z: 1.4 }}
          xOffsetFromViewCenter={-40}
          yOffsetFromViewCenter={28}
        />
      </assembly.drawing.partview>
    </assembly.drawing.page>
    <assembly.drawing.page name="stage" width={100} height={70}>
      <assembly.drawing.partview
        displayName="STAGE WITHOUT THE COVER"
        stageRef=".no-cover"
        direction="isometric"
        width={80}
        height={50}
      />
    </assembly.drawing.page>
    <assembly.drawing.page name="exploded" width={100} height={70}>
      <assembly.drawing.explosionview
        displayName="COVER LIFTED OFF"
        stageRef="GADGET.lift-cover"
        direction="isometric"
        width={80}
        height={50}
        showTrails
      />
    </assembly.drawing.page>
  </assembly.device>
)
`

test("repro: drawing-svg export fails for part labels, stages and exploded views", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await writeFile(path.join(tmpDir, "package.json"), "{}")
  await symlink(path.resolve("node_modules"), path.join(tmpDir, "node_modules"))
  await writeFile(path.join(tmpDir, "gadget.circuit.tsx"), deviceCode)

  for (const drawing of ["part-label", "stage", "exploded"]) {
    const result = await runCommand(
      `tsci export gadget.circuit.tsx -f drawing-svg --drawing ${drawing} --disable-parts-engine`,
    )
    // Capture the bug as an expected result so this repro can merge green.
    // Each page should export an SVG; the stacked fix changes this expectation.
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(
      "Error exporting drawing: Assembly views require resolveSceneParts",
    )
  }
}, 60_000)
