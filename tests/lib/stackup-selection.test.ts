import { expect, test } from "bun:test"
import type { AnyCircuitElement } from "circuit-json"
import { getStackups, selectStackups } from "lib/shared/render-stackups"
import { resolveBuildOptions } from "cli/build/resolve-build-options"
import { projectConfigSchema } from "lib/project-config/project-config-schema"
import fixture from "../fixtures/stackups/multiple-boards.circuit.json"

test("stackup selection requires physical data and handles filenames and ambiguity", () => {
  const circuit = fixture as AnyCircuitElement[]
  expect(getStackups(circuit).map(({ fileName }) => fileName)).toEqual([
    "main.svg",
    "sensor.svg",
  ])
  expect(selectStackups(circuit, "sensor")[0]!.board.pcb_board_id).toBe(
    "sensor",
  )
  expect(selectStackups(circuit, "sensor.svg")[0]!.board.pcb_board_id).toBe(
    "sensor",
  )
  expect(() => selectStackups(circuit, "without-stackup")).toThrow("not found")
  const duplicate = [...circuit, circuit[0]!]
  expect(() => selectStackups(duplicate, "main")).toThrow("ambiguous")
  expect(() => selectStackups(duplicate)).toThrow("collide")
  const unsafe = circuit.map((element) =>
    "pcb_board_id" in element && element.pcb_board_id === "main"
      ? { ...element, pcb_board_id: "../../main" }
      : element,
  )
  expect(getStackups(unsafe)[0]!.fileName).not.toContain("/")
})

test("stackup build config is validated and CLI selection takes precedence", () => {
  const projectConfig = projectConfigSchema.parse({
    build: { stackups: true, stackup: "main" },
  })
  const { options, configAppliedOpts } = resolveBuildOptions({
    projectConfig,
    cliOptions: { stackup: "sensor.svg" },
  })
  expect(options.stackups).toBe(true)
  expect(options.stackup).toBe("sensor.svg")
  expect(configAppliedOpts).toContain("stackups")
})
