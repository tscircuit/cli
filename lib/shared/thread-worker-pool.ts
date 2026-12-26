import { Worker } from "node:worker_threads"

type QueuedJob<TJob, TResult> = {
  job: TJob
  resolve: (result: TResult) => void
  reject: (error: Error) => void
}

type WorkerSlot<TJob, TResult> = {
  worker: Worker | null
  currentJob: QueuedJob<TJob, TResult> | null
  currentJobStartedAt: number | null
  timeoutId: NodeJS.Timeout | null
  currentStatus: string | null
}

type ThreadWorkerPoolOptions<TJob, TWorkerInput, TWorkerOutput, TResult> = {
  concurrency: number
  workerEntrypointPath: string
  createMessage: (job: TJob) => TWorkerInput
  isLogMessage: (message: TWorkerOutput) => boolean
  getLogLines: (message: TWorkerOutput) => string[]
  getStatusLine?: (message: TWorkerOutput) => string | null
  isCompletionMessage: (message: TWorkerOutput) => boolean
  getResult: (message: TWorkerOutput) => TResult
  shouldStopOnMessage?: (message: TWorkerOutput) => boolean
  onLog?: (lines: string[]) => void
  cancellationError?: Error
  jobTimeoutMs?: number
  heartbeatIntervalMs?: number
  describeJob?: (job: TJob) => string
}

const asError = (error: unknown) =>
  error instanceof Error ? error : new Error(String(error))

const DEFAULT_WORKER_JOB_TIMEOUT_MS = 3 * 60 * 1000
const DEFAULT_HEARTBEAT_INTERVAL_MS = 30 * 1000

export class ThreadWorkerPool<TJob, TWorkerInput, TWorkerOutput, TResult> {
  private readonly workers: Array<WorkerSlot<TJob, TResult>>
  private jobQueue: Array<QueuedJob<TJob, TResult>> = []
  private options: ThreadWorkerPoolOptions<
    TJob,
    TWorkerInput,
    TWorkerOutput,
    TResult
  >
  private stopped = false
  private stopReason: Error | null = null
  private heartbeatIntervalId: NodeJS.Timeout | null = null

  constructor(
    options: ThreadWorkerPoolOptions<
      TJob,
      TWorkerInput,
      TWorkerOutput,
      TResult
    >,
  ) {
    this.options = options
    this.workers = Array.from({ length: options.concurrency }, () => ({
      worker: null,
      currentJob: null,
      currentJobStartedAt: null,
      timeoutId: null,
      currentStatus: null,
    }))
  }

  private describeJob(job: TJob): string {
    if (this.options.describeJob) {
      return this.options.describeJob(job)
    }

    if (typeof job === "object" && job !== null) {
      const jobCandidate = job as Record<string, unknown>
      if (typeof jobCandidate.filePath === "string") {
        return jobCandidate.filePath
      }
      if (typeof jobCandidate.id === "string") {
        return jobCandidate.id
      }
      if (typeof jobCandidate.outputPath === "string") {
        return jobCandidate.outputPath
      }
    }

    return "unknown-job"
  }

  private startHeartbeat(): void {
    if (!this.options.onLog || this.heartbeatIntervalId) {
      return
    }

    const heartbeatIntervalMs =
      this.options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS
    if (heartbeatIntervalMs <= 0) {
      return
    }

    this.heartbeatIntervalId = setInterval(() => {
      const busyWorkers = this.workers.filter(
        (worker) => worker.currentJob,
      ).length
      const totalWorkers = this.workers.length
      const idleWorkers = totalWorkers - busyWorkers
      const queuedJobs = this.jobQueue.length
      const now = Date.now()
      const workerDetails = this.workers.map((worker, index) => {
        if (!worker.currentJob || !worker.currentJobStartedAt) {
          return `w${index}:idle`
        }

        const runningForMs = now - worker.currentJobStartedAt
        const jobDescription = this.describeJob(worker.currentJob.job)
        const statusSuffix = worker.currentStatus
          ? ` status=${worker.currentStatus}`
          : ""
        return `w${index}:busy task=${jobDescription} running_ms=${runningForMs}${statusSuffix}`
      })

      this.options.onLog?.([
        `[worker-pool] heartbeat: workers busy=${busyWorkers}/${totalWorkers}, idle=${idleWorkers}, queued_jobs=${queuedJobs} | ${workerDetails.join(" | ")}`,
      ])
    }, heartbeatIntervalMs)

    this.heartbeatIntervalId.unref?.()
  }

  private stopHeartbeat(): void {
    if (!this.heartbeatIntervalId) {
      return
    }

    clearInterval(this.heartbeatIntervalId)
    this.heartbeatIntervalId = null
  }

  private getWorker(slot: WorkerSlot<TJob, TResult>): Worker {
    if (!slot.worker) {
      slot.worker = new Worker(this.options.workerEntrypointPath)
      this.attachWorkerHandlers(slot, slot.worker)
    }
    return slot.worker
  }

  private clearWorkerTimeout(threadWorker: WorkerSlot<TJob, TResult>): void {
    if (threadWorker.timeoutId) {
      clearTimeout(threadWorker.timeoutId)
      threadWorker.timeoutId = null
    }
  }

  private startJobTimeout(threadWorker: WorkerSlot<TJob, TResult>): void {
    this.clearWorkerTimeout(threadWorker)

    const timeoutMs =
      this.options.jobTimeoutMs === undefined
        ? DEFAULT_WORKER_JOB_TIMEOUT_MS
        : this.options.jobTimeoutMs

    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      return
    }

    const job = threadWorker.currentJob
    if (!job) {
      return
    }

    threadWorker.timeoutId = setTimeout(() => {
      if (threadWorker.currentJob !== job) {
        return
      }

      const jobDescription = this.describeJob(job.job)
      this.options.onLog?.([
        `[worker-pool] timeout: task=${jobDescription} timeout_ms=${timeoutMs}; replacing worker`,
      ])

      const timeoutError = new Error(
        `Worker job timed out after ${timeoutMs}ms`,
      )

      void this.detachWorker(threadWorker, timeoutError)
        ?.terminate()
        .catch(() => undefined)
    }, timeoutMs)
  }

  private detachWorker(
    slot: WorkerSlot<TJob, TResult>,
    reason: Error,
  ): Worker | null {
    // Detach before finishJob can dispatch more work. A late exit from this
    // worker must not settle a job belonging to its replacement.
    const worker = slot.worker
    slot.worker = null
    this.finishJob(slot, (job) => job.reject(reason))
    return worker
  }

  private finishJob(
    threadWorker: WorkerSlot<TJob, TResult>,
    action: (job: QueuedJob<TJob, TResult>) => void,
  ): void {
    const job = threadWorker.currentJob
    if (!job) {
      return
    }

    this.clearWorkerTimeout(threadWorker)
    threadWorker.currentJob = null
    threadWorker.currentJobStartedAt = null
    threadWorker.currentStatus = null
    try {
      action(job)
    } catch (error) {
      job.reject(asError(error))
    }
    this.processQueue()
  }

  private attachWorkerHandlers(
    threadWorker: WorkerSlot<TJob, TResult>,
    worker: Worker,
  ): void {
    worker.on("message", (message: TWorkerOutput) => {
      if (threadWorker.worker !== worker) {
        return
      }

      if (this.options.isLogMessage(message)) {
        threadWorker.currentStatus =
          this.options.getStatusLine?.(message) ?? null
        this.options.onLog?.(this.options.getLogLines(message))
        return
      }

      if (!this.options.isCompletionMessage(message)) {
        return
      }

      this.finishJob(threadWorker, (job) => {
        if (
          this.options.shouldStopOnMessage?.(message) &&
          this.options.cancellationError
        ) {
          void this.stop(this.options.cancellationError)
        }

        job.resolve(this.options.getResult(message))
      })
    })

    worker.on("error", (error) => {
      if (threadWorker.worker !== worker) {
        return
      }

      const reason = asError(error)
      void this.detachWorker(threadWorker, reason)
        ?.terminate()
        .catch(() => undefined)
      this.options.onLog?.([`Worker error: ${reason.message}`])
    })

    worker.on("exit", (code) => {
      if (threadWorker.worker !== worker) return

      // Even a clean exit is a failure if the worker never sent a result.
      this.detachWorker(
        threadWorker,
        new Error(`Worker exited with code ${code}`),
      )
    })
  }

  private processQueue(): void {
    if (this.stopped || this.jobQueue.length === 0) return

    const slot = this.workers.find((worker) => !worker.currentJob)
    if (!slot) return

    while (!this.stopped) {
      const job = this.jobQueue.shift()
      if (!job) return
      slot.currentJob = job
      slot.currentStatus = null
      try {
        this.getWorker(slot).postMessage(this.options.createMessage(job.job))
      } catch (error) {
        // A message that cannot be cloned never reached the worker.
        slot.currentJob = null
        job.reject(asError(error))
        continue
      }
      slot.currentJobStartedAt = Date.now()
      this.startJobTimeout(slot)
      return
    }
  }

  async queueJob(job: TJob): Promise<TResult> {
    if (this.stopped) {
      return Promise.reject(this.stopReason ?? new Error("Worker pool stopped"))
    }

    this.startHeartbeat()

    return new Promise((resolve, reject) => {
      this.jobQueue.push({ job, resolve, reject })
      this.processQueue()
    })
  }

  async stop(reason: Error): Promise<void> {
    if (this.stopped) return

    this.stopped = true
    this.stopHeartbeat()
    this.stopReason = reason
    this.rejectQueuedJobs(reason)
  }

  private rejectQueuedJobs(reason: Error): void {
    for (const queuedJob of this.jobQueue) {
      queuedJob.reject(reason)
    }
    this.jobQueue = []
  }

  async terminate(): Promise<void> {
    this.stopHeartbeat()
    const reason = this.stopReason ?? new Error("Worker pool terminated")
    this.rejectQueuedJobs(reason)
    await Promise.all(
      this.workers.map((slot) => this.detachWorker(slot, reason)?.terminate()),
    )
  }
}
