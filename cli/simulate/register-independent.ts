import { readFile, writeFile } from "node:fs/promises"
import {
  ChannelTransientAnalysisSolver,
  Diagnostic,
} from "@tscircuit/signal-integrity-pipeline"
import { createNativeSolver } from "@tscircuit/signal-integrity-pipeline/node"
import type { Command } from "commander"

type DeckOptions = {
  output: string
  sampleStepSeconds: string
  workers?: string
  relaxLineBreakpoints?: boolean
}

export const registerIndependent = (simulate: Command) => {
  simulate
    .command("independent")
    .description(
      "Run a flat SPICE transient deck in electrically independent groups with native ngspice",
    )
    .argument("<file>", "Lossless transmission line .cir file")
    .requiredOption(
      "--sample-step-seconds <seconds>",
      "Output grid spacing in seconds, dividing the transient duration",
    )
    .requiredOption("--output <file>", "New ASCII raw file")
    .option("--workers <count>", "Maximum concurrent ngspice processes")
    .option(
      "--relax-line-breakpoints",
      "Use REL=2 on lossless lines (may shift crossings)",
    )
    .action(async (file: string, options: DeckOptions) => {
      try {
        const sampleStepSeconds = Number(options.sampleStepSeconds)
        if (!Number.isFinite(sampleStepSeconds) || sampleStepSeconds <= 0)
          throw new Error("--sample-step-seconds must be positive and finite")
        let maxConcurrentRuns: number | undefined
        if (options.workers !== undefined) {
          maxConcurrentRuns = Number(options.workers)
          if (
            !Number.isSafeInteger(maxConcurrentRuns) ||
            maxConcurrentRuns <= 0
          )
            throw new Error("--workers must be a positive integer")
        }
        const result = await ChannelTransientAnalysisSolver.solveIndependent({
          deck: await readFile(file, "utf8"),
          runSolver: createNativeSolver({ maxConcurrentRuns }),
          sampleStepSeconds,
          relaxLineBreakpoints: options.relaxLineBreakpoints === true,
        })
        await writeFile(options.output, result.toRaw(), { flag: "wx" })
        console.log(
          JSON.stringify({
            jobs: result.jobs.length,
            vectors: result.vectors.length,
            sampleStepSeconds,
            relaxLineBreakpoints: result.relaxLineBreakpoints,
          }),
        )
      } catch (error) {
        const issue = Diagnostic.from(error)
        if (issue) console.error(JSON.stringify(issue))
        else console.error(error instanceof Error ? error.message : error)
        process.exit(1)
      }
    })
}
