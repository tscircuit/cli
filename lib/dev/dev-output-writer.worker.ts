import { parentPort, workerData } from "node:worker_threads"
import { buildFile } from "cli/build/build-file"
import { loadRuntimeProjectConfig } from "lib/project-config"
import type {
  DevOutputBuildJob,
  DevOutputBuildResult,
} from "./dev-output-writer"

const { componentFilePath, outputPath, projectDir } =
  workerData as DevOutputBuildJob

let result: DevOutputBuildResult
try {
  const config = await loadRuntimeProjectConfig(projectDir, {
    throwOnError: true,
  })
  const outcome = await buildFile(componentFilePath, outputPath, projectDir, {
    ignoreErrors: true,
    ignoreWarnings: true,
    platformConfig: config?.platformConfig,
  })
  result = { ok: outcome.ok, error: outcome.isFatalError?.message }
} catch (error) {
  result = {
    ok: false,
    error: error instanceof Error ? error.message : String(error),
  }
}
// The parent terminates this worker after receiving the result.
parentPort!.postMessage(result)
