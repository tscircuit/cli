import { expect, test } from "bun:test"
import fs from "node:fs"
import { join } from "node:path"
import { getCliTestFixture } from "../../fixtures/get-cli-test-fixture"
import {
  measureOpaqueBounds,
  wideBoard216x84CircuitJson,
} from "../../fixtures/three-d-render-fixture"

test("tsci snapshot --3d supports --width, --height, --scale, and --fit on a wide board", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(
    join(tmpDir, "wide.circuit.json"),
    JSON.stringify(wideBoard216x84CircuitJson),
  )

  const result = await runCommand(
    "tsci snapshot wide.circuit.json --3d --pcb-only --camera-preset top-center-angled --width 1200 --height 450 --scale 2 --fit --update",
  )

  expect(result.exitCode).toBe(0)
  const snap3dPath = join(tmpDir, "__snapshots__", "wide.circuit-3d.snap.png")
  expect(fs.existsSync(snap3dPath)).toBe(true)

  const bounds = await measureOpaqueBounds(
    new Uint8Array(await Bun.file(snap3dPath).arrayBuffer()),
  )
  expect(bounds.imageWidth).toBe(1200)
  expect(bounds.imageHeight).toBe(450)
  expect(bounds.occupiedWidth).toBeGreaterThan(1050)
  expect(bounds.occupiedHeight).toBeGreaterThan(200)
  expect(bounds.minX).toBeGreaterThan(5)
  expect(bounds.maxX).toBeLessThan(1194)
}, 120_000)

test("tsci export -f 3d-png supports --camera-preset, --width, --height, --supersampling, --fit, and --zoom", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(
    join(tmpDir, "wide.circuit.json"),
    JSON.stringify(wideBoard216x84CircuitJson),
  )

  const outPng = join(tmpDir, "wide-fitted.png")
  const result = await runCommand(
    `tsci export wide.circuit.json -f 3d-png --camera-preset top-center-angled --width 1000 --height 400 --supersampling 2 --fit --zoom 1.02 -o ${outPng}`,
  )

  expect(result.exitCode).toBe(0)
  expect(result.stderr).toBe("")
  const bounds = await measureOpaqueBounds(
    new Uint8Array(await Bun.file(outPng).arrayBuffer()),
  )
  expect(bounds.imageWidth).toBe(1000)
  expect(bounds.imageHeight).toBe(400)
  expect(bounds.occupiedWidth).toBeGreaterThan(880)
  expect(bounds.minX).toBeGreaterThan(0)
  expect(bounds.maxX).toBeLessThan(999)
}, 120_000)

test("tsci export -f 3d-png writes default -3d.png file and rejects incompatible flags cleanly", async () => {
  const { tmpDir, runCommand } = await getCliTestFixture()
  await Bun.write(
    join(tmpDir, "wide.circuit.json"),
    JSON.stringify(wideBoard216x84CircuitJson),
  )

  const okResult = await runCommand("tsci export wide.circuit.json -f 3d-png")
  expect(okResult.exitCode).toBe(0)
  const defaultOutPath = join(tmpDir, "wide.circuit-3d.png")
  expect(fs.existsSync(defaultOutPath)).toBe(true)
  const defaultBounds = await measureOpaqueBounds(
    new Uint8Array(await Bun.file(defaultOutPath).arrayBuffer()),
  )
  expect(defaultBounds.imageWidth).toBe(800)
  expect(defaultBounds.imageHeight).toBe(600)

  const badExport = await runCommand(
    "tsci export wide.circuit.json -f pcb-svg --fit",
  )
  expect(badExport.exitCode).not.toBe(0)
  expect(badExport.stderr).toContain("require --format 3d-png")

  const badSnapshot = await runCommand(
    "tsci snapshot wide.circuit.json --pcb-only --width 1200 --update",
  )
  expect(badSnapshot.exitCode).not.toBe(0)
  expect(badSnapshot.stderr).toContain("require --3d")
}, 120_000)
