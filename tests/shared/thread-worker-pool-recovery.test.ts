import { afterAll, expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import { ThreadWorkerPool } from "lib/shared/thread-worker-pool"
import { temporaryDirectory } from "tempy"

const dir = temporaryDirectory()
const workerEntrypointPath = path.join(dir, "worker.cjs")
fs.writeFileSync(
  workerEntrypointPath,
  `
    const { parentPort } = require("node:worker_threads")
    parentPort.on("message", (job) => {
      if (job === "throw") throw new Error("render failed")
      if (job === "exit") process.exit(7)
      if (job === "close") process.exit(0)
      if (job !== "wait") parentPort.postMessage(job)
    })
  `,
)
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const createPool = () =>
  new ThreadWorkerPool<string, unknown, string, string>({
    concurrency: 1,
    workerEntrypointPath,
    createMessage: (job) => (job === "uncloneable" ? () => {} : job),
    isLogMessage: () => false,
    getLogLines: () => [],
    isCompletionMessage: () => true,
    getResult: (message) => {
      if (message === "bad result") throw new Error("unexpected result")
      return message
    },
    jobTimeoutMs: 0,
  })

for (const failure of ["throw", "exit", "close", "uncloneable", "bad result"]) {
  test(`worker pool continues after ${failure} without losing the next job`, async () => {
    const pool = createPool()
    try {
      const results = await Promise.allSettled(
        ["first", failure, "next", "last"].map((job) => pool.queueJob(job)),
      )
      expect(results).toEqual([
        { status: "fulfilled", value: "first" },
        { status: "rejected", reason: expect.any(Error) },
        { status: "fulfilled", value: "next" },
        { status: "fulfilled", value: "last" },
      ])
    } finally {
      await pool.terminate()
    }
  })
}

test("stop rejects jobs queued in the same turn but lets active work finish", async () => {
  const pool = createPool()
  try {
    const reason = new Error("cancelled")
    const results = Promise.allSettled([
      pool.queueJob("active"),
      pool.queueJob("queued"),
    ])
    await pool.stop(reason)
    expect(await results).toEqual([
      { status: "fulfilled", value: "active" },
      { status: "rejected", reason },
    ])
  } finally {
    await pool.terminate()
  }
})

test("terminate settles outstanding jobs and allows a fresh start", async () => {
  const pool = createPool()
  try {
    const results = Promise.allSettled([
      pool.queueJob("wait"),
      pool.queueJob("queued"),
    ])
    await pool.terminate()
    expect((await results).map((r) => r.status)).toEqual([
      "rejected",
      "rejected",
    ])
    await expect(pool.queueJob("new")).resolves.toBe("new")
  } finally {
    await pool.terminate()
  }
})
