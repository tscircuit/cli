import { expect, test } from "bun:test"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import JSZip from "jszip"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import { firmwareReferenceJson } from "../../fixtures/firmware-reference-json"

test("Gerber export succeeds when prebuilt JSON contains a firmware warning", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  const entry = path.join(tmpDir, "reference.circuit.json")
  const output = path.join(tmpDir, "reference-gerbers.zip")
  await writeFile(
    entry,
    JSON.stringify([
      ...firmwareReferenceJson(),
      {
        type: "pcb_board",
        pcb_board_id: "board",
        center: { x: 0, y: 0 },
        width: 20,
        height: 15,
        num_layers: 2,
        material: "fr4",
        thickness: 1.6,
      },
      {
        type: "source_firmware_compatibility_warning",
        source_firmware_compatibility_warning_id: "firmware_warning",
        warning_type: "source_firmware_compatibility_warning",
        rule: "required_capacitor_missing",
        source_component_ids: ["source_component_mcu"],
        source_port_ids: [],
        message: "U1.VREF requires a populated capacitor",
      },
    ]),
  )
  const result = await runCommand(
    `tsci export ${entry} --format gerbers --output ${output}`,
  )
  expect(result.exitCode).toBe(0)
  const archive = await JSZip.loadAsync(await readFile(output))
  expect(archive.file("Edge_Cuts.gbr")).not.toBeNull()
}, 30000)
