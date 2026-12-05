import { expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import { ThreadWorkerPool } from "lib/shared/thread-worker-pool"
import { temporaryDirectory } from "tempy"

type CrashJob = {
  id: string
  action?: "throw" | "exit-nonzero" | "exit-zero"
}

type CrashWorkerMessage =
  | {
      message_type: "done"
      id: string
    }
  | {
      message_type: "log"
      log_lines: string[]
    }

const writeCrashWorker = () => {
  const tempDir = temporaryDirectory()
  const workerPath = path.join(tempDir, "crash-worker.js")

  fs.writeFileSync(
    workerPath,
    [
      'const { parentPort } = require("node:worker_threads")',
      'if (!parentPort) throw new Error("Worker must run in worker thread")',
      'parentPort.on("message", (msg) => {',
      '  if (msg.action === "throw") {',
      '    setTimeout(() => { throw new Error("boom:" + msg.id) }, 10)',
      "    return",
      "  }",
      '  if (msg.action === "exit-nonzero") {',
      "    setTimeout(() => { process.exit(2) }, 10)",
      "    return",
      "  }",
      '  if (msg.action === "exit-zero") {',
      "    setTimeout(() => { process.exit(0) }, 10)",
      "    return",
      "  }",
      '  parentPort.postMessage({ message_type: "done", id: msg.id })',
      "})",
    ].join("\n"),
    "utf-8",
  )

  return workerPath
}

const createPool = (workerPath: string) =>
  new ThreadWorkerPool<CrashJob, CrashJob, CrashWorkerMessage, string>({
    concurrency: 1,
    workerEntrypointPath: workerPath,
    createMessage: (job) => job,
    isLogMessage: (message) => message.message_type === "log",
    getLogLines: (message) =>
      message.message_type === "log" ? message.log_lines : [],
    isCompletionMessage: (message) => message.message_type === "done",
    getResult: (message) => {
      if (message.message_type !== "done") {
        throw new Error("Expected done message")
      }
      return message.id
    },
    jobTimeoutMs: 2000,
  })

const awaitWithTimeout = <T>(promise: Promise<T>, timeoutMs: number) =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(`Timed out waiting after ${timeoutMs}ms`)),
        timeoutMs,
      ),
    ),
  ])

test("queued job completes on replacement worker after worker throws uncaught error", async () => {
  const pool = createPool(writeCrashWorker())
  try {
    const failingJob = pool.queueJob({ id: "crash-1", action: "throw" })
    const queuedJob = pool.queueJob({ id: "after-throw" })

    await expect(awaitWithTimeout(failingJob, 1500)).rejects.toThrow(
      /boom:crash-1/,
    )
    await expect(awaitWithTimeout(queuedJob, 1500)).resolves.toBe("after-throw")
  } finally {
    await pool.terminate()
  }
})

test("queued job completes on replacement worker after worker exits with non-zero code", async () => {
  const pool = createPool(writeCrashWorker())
  try {
    const failingJob = pool.queueJob({ id: "exit-2", action: "exit-nonzero" })
    const queuedJob = pool.queueJob({ id: "after-exit-nonzero" })

    await expect(awaitWithTimeout(failingJob, 1500)).rejects.toThrow(
      /exited with code 2/i,
    )
    await expect(awaitWithTimeout(queuedJob, 1500)).resolves.toBe(
      "after-exit-nonzero",
    )
  } finally {
    await pool.terminate()
  }
})

test("worker exiting with code 0 mid-job rejects active job and runs queued job on replacement worker", async () => {
  const pool = createPool(writeCrashWorker())
  try {
    const failingJob = pool.queueJob({ id: "exit-0", action: "exit-zero" })
    const queuedJob = pool.queueJob({ id: "after-exit-zero" })

    await expect(awaitWithTimeout(failingJob, 1500)).rejects.toThrow(
      /exited with code 0/i,
    )
    await expect(awaitWithTimeout(queuedJob, 1500)).resolves.toBe(
      "after-exit-zero",
    )
  } finally {
    await pool.terminate()
  }
})
