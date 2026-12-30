import { mock } from "bun:test"
import { ThreadWorkerPool } from "../../lib/shared/thread-worker-pool"
import "./runframe-cdn-preload"

// Keep the real worker and logger, but sample while this short build is active.
class FastHeartbeatPool extends ThreadWorkerPool<
  unknown,
  unknown,
  unknown,
  unknown
> {
  constructor(options: ConstructorParameters<typeof ThreadWorkerPool>[0]) {
    super({ ...options, heartbeatIntervalMs: 25 })
  }
}

mock.module("../../lib/shared/thread-worker-pool", () => ({
  ThreadWorkerPool: FastHeartbeatPool,
}))
