import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import type { AnyCircuitElement } from "circuit-json"
import { exportSnippet } from "lib/shared/export-snippet"

test("relative -o is resolved from the working directory, not the input file's directory", async () => {
  const inputDirectory = await mkdtemp(path.join(tmpdir(), "tsci-export-input-"))
  const workingDirectory = await mkdtemp(path.join(tmpdir(), "tsci-export-cwd-"))
  const circuitJsonPath = path.join(inputDirectory, "board.circuit.json")
  const previousWorkingDirectory = process.cwd()

  try {
    const circuitJson: AnyCircuitElement[] = [
      {
        type: "source_component",
        source_component_id: "source_0",
        ftype: "simple_resistor",
        name: "R1",
        resistance: 1000,
      },
    ]
    await writeFile(circuitJsonPath, JSON.stringify(circuitJson))
    process.chdir(workingDirectory)

    let exitCode: number | undefined
    let outputDestination: string | undefined
    await exportSnippet({
      filePath: circuitJsonPath,
      format: "json",
      outputPath: "board.circuit.json",
      writeFile: true,
      onExit: (code) => {
        exitCode = code
      },
      onError: (message) => {
        throw new Error(message)
      },
      onSuccess: ({ outputDestination: destination }) => {
        outputDestination = destination
      },
    })

    expect(exitCode).toBe(0)
    expect(outputDestination).toBe(path.join(workingDirectory, "board.circuit.json"))
    expect(existsSync(path.join(workingDirectory, "board.circuit.json"))).toBe(true)
    expect(existsSync(path.join(inputDirectory, "board.circuit.json"))).toBe(false)
  } finally {
    process.chdir(previousWorkingDirectory)
    await rm(inputDirectory, { recursive: true, force: true })
    await rm(workingDirectory, { recursive: true, force: true })
  }
})
