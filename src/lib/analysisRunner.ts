/**
 * Runs a page's analyses on one shared analysis pool (mxlweb-core's
 * `createAnalysisPool`), created on first use and terminated by `dispose()`.
 *
 * - Latest wins per analysis: at most one run in flight and one pending; a
 *   newer request replaces the pending one. A superseded run reports nothing
 *   and posts no further calls, so the newer one starts when its current pool
 *   calls end.
 * - Each run has a timeout, counted only while one of its calls is on a worker
 *   (not while it waits behind other analyses). A timeout errors that run, then
 *   terminates and recreates the pool (terminating is the only way to stop a
 *   solve). The runs that had calls on the old pool are resubmitted once; an
 *   analysis interrupted a second time errors. Any other error is only shown.
 * - A job is anything that runs on the pool: a `runValidation` call, a batched
 *   scan ({@link batchedJob}), or another pool call. It must use `ctx.pool` /
 *   `ctx.executor`, which queue and time its calls; a new pool method needs its
 *   line in `gated` below. A resubmitted job gets a new context and may
 *   continue where it stopped.
 */
import {
  wasmExecutor,
  type AnalysisPool,
  type Executor,
} from "@computational-biology-aachen/mxlweb-core/analysis";

export type RunError = { message: string; hints: string[] };

export interface RunContext<P> {
  /** The page's pool, as this run may use it (queued and timed). */
  pool: AnalysisPool;
  /** The C op-tree executor on `pool`, for `runValidation`. */
  executor: Executor;
  /** The pool's size: pass it as `runValidation`'s `concurrency`. */
  concurrency: number;
  /** Reports partial output (e.g. a finished batch of scan points). */
  partial(value: P): void;
}

export interface Job<R, P = never> {
  run: (ctx: RunContext<P>) => Promise<R>;
}

export interface RunHandlers<R, P> {
  timeoutInSeconds: number;
  onResult(result: R): void;
  onError(err: RunError): void;
  onPartial?(value: P): void;
}

export interface AnalysisRunner {
  /** Runs `job` for the analysis `key`, latest wins. */
  run<R, P = never>(
    key: number,
    job: Job<R, P>,
    handlers: RunHandlers<R, P>,
  ): void;
  /** Drops the analysis' runs; an in-flight one ends unreported. */
  cancel(key: number): void;
  /** Terminates the pool; every later result is ignored. */
  dispose(): void;
}

type Request = {
  job: Job<unknown, unknown>;
  handlers: RunHandlers<unknown, unknown>;
};

type Slot = { inFlight?: Attempt; pending?: Request };

type Attempt = {
  slot: Slot;
  request: Request;
  /** How often this request was interrupted before. */
  interruptions: number;
  /** Set when a recycle terminated one of its calls. */
  killed: boolean;
  /** Calls on the pool now; the timeout runs down while there are any. */
  active: number;
  msLeft: number;
  activeSince: number;
  timer?: ReturnType<typeof setTimeout>;
};

type Call = {
  attempt: Attempt;
  /** Resolves, when the call ends, to what hands its outcome to the job. */
  post(pool: AnalysisPool): Promise<() => void>;
  reject(e: Error): void;
};

export const TIMEOUT_ERROR: RunError = {
  message: "Simulation timed out",
  hints: ["Increase the simulation timeout in the analysis settings"],
};

export const INTERRUPTED_ERROR: RunError = {
  message: "Simulation interrupted",
  hints: [
    "Other analyses timed out twice while this one ran; increase their timeouts",
  ],
};

export function errorOf(e: unknown): RunError {
  return { message: e instanceof Error ? e.message : String(e), hints: [] };
}

export function createAnalysisRunner(
  createPool: () => AnalysisPool,
): AnalysisRunner {
  const slots = new Map<number, Slot>();
  let pool: AnalysisPool | null = null;
  let generation = 0;
  let disposed = false;
  let queue: Call[] = [];
  let running = 0;
  /** The attempts with calls on the current pool. */
  const onPool = new Set<Attempt>();

  const currentPool = () => (pool ??= createPool());

  /** Whether `attempt` may still report and post calls. */
  const isLive = (attempt: Attempt) =>
    !disposed &&
    !attempt.killed &&
    attempt.slot.inFlight === attempt &&
    !attempt.slot.pending;

  /** Drops dead calls, then posts queued ones while workers are free. */
  const pump = () => {
    const dead = queue.filter((c) => !isLive(c.attempt));
    queue = queue.filter((c) => isLive(c.attempt));
    for (const c of dead) c.reject(new Error("Cancelled"));
    while (queue.length > 0 && running < currentPool().concurrency) {
      dispatch(queue.shift()!);
    }
  };

  const dispatch = ({ attempt, post }: Call) => {
    const postedIn = generation;
    running++;
    if (attempt.active++ === 0) {
      onPool.add(attempt);
      attempt.activeSince = performance.now();
      attempt.timer = setTimeout(() => timeOut(attempt), attempt.msLeft);
    }
    void post(currentPool()).then((handOver) => {
      if (postedIn === generation) running--;
      if (--attempt.active === 0) {
        if (postedIn === generation) onPool.delete(attempt);
        clearTimeout(attempt.timer);
        attempt.msLeft -= performance.now() - attempt.activeSince;
      }
      handOver();
      pump();
    });
  };

  /** Queues one pool call of `attempt`. */
  const call = <T>(
    attempt: Attempt,
    fn: (pool: AnalysisPool) => Promise<T>,
  ): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      queue.push({
        attempt,
        reject,
        post: (p) =>
          fn(p).then(
            (value) => () => resolve(value),
            (e: unknown) => () => reject(e),
          ),
      });
      pump();
    });

  const timeOut = (attempt: Attempt) => {
    if (disposed) return;
    const report = isLive(attempt);
    // Every run with a call on this pool dies with it, its queued calls too:
    // none of them may go to the new pool, which gets the resubmitted run
    for (const a of onPool) {
      a.killed = true;
      clearTimeout(a.timer);
    }
    onPool.clear();
    const old = pool;
    pool = null;
    generation++;
    running = 0;
    old?.terminate();
    // A superseded or cancelled run only had to free its worker
    settle(attempt, () => {
      if (report) attempt.request.handlers.onError(TIMEOUT_ERROR);
    });
    pump();
  };

  /** Ends `attempt`: starts the newer request if there is one, else `report`s. */
  const settle = (attempt: Attempt, report: () => void) => {
    const { slot } = attempt;
    if (disposed || slot.inFlight !== attempt) return;
    slot.inFlight = undefined;
    const { pending } = slot;
    slot.pending = undefined;
    if (pending) start(slot, pending, 0);
    else report();
  };

  const start = (slot: Slot, request: Request, interruptions: number) => {
    const { job, handlers } = request;
    const attempt: Attempt = {
      slot,
      request,
      interruptions,
      killed: false,
      active: 0,
      msLeft: handlers.timeoutInSeconds * 1000,
      activeSince: 0,
    };
    slot.inFlight = attempt;
    const run = async () => {
      const { concurrency } = currentPool();
      const gated: AnalysisPool = {
        concurrency,
        runTree: (req) => call(attempt, (p) => p.runTree(req)),
        runAdjoint: (req, cot) => call(attempt, (p) => p.runAdjoint(req, cot)),
        terminate() {
          throw new Error("A job can't terminate the page's pool");
        },
      };
      return job.run({
        pool: gated,
        executor: wasmExecutor(gated.runTree),
        concurrency,
        partial: (value) => {
          if (isLive(attempt)) handlers.onPartial?.(value);
        },
      });
    };
    run().then(
      (result) => settle(attempt, () => handlers.onResult(result)),
      (e: unknown) =>
        settle(attempt, () => {
          if (!attempt.killed) handlers.onError(errorOf(e));
          else if (interruptions === 0) start(slot, request, 1);
          else handlers.onError(INTERRUPTED_ERROR);
        }),
    );
  };

  return {
    run(key, job, handlers) {
      if (disposed) return;
      let slot = slots.get(key);
      if (!slot) slots.set(key, (slot = {}));
      const request = { job, handlers } as Request;
      if (slot.inFlight) {
        slot.pending = request;
        pump();
      } else {
        start(slot, request, 0);
      }
    },
    cancel(key) {
      const slot = slots.get(key);
      if (!slot) return;
      slots.delete(key);
      slot.inFlight = undefined;
      slot.pending = undefined;
      pump();
    },
    dispose() {
      disposed = true;
      slots.clear();
      pump();
      pool?.terminate();
      pool = null;
    },
  };
}

/**
 * A job over `items` in batches of `size`, run one after another so partial
 * output arrives as batches finish. A resubmitted job continues with the
 * batches that didn't finish. Resolves to every batch's output, in order.
 */
export function batchedJob<T, B>(
  items: T[],
  size: number,
  runBatch: (
    batch: T[],
    start: number,
    ctx: Omit<RunContext<never>, "partial">,
  ) => Promise<B>,
): Job<B[], { start: number; value: B }> {
  const done: B[] = [];
  return {
    async run(ctx) {
      for (let b = done.length; b * size < items.length; b++) {
        const start = b * size;
        const value = await runBatch(
          items.slice(start, start + size),
          start,
          ctx,
        );
        done.push(value);
        ctx.partial({ start, value });
      }
      return done;
    },
  };
}
