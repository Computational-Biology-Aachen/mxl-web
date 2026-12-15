import type {
  AdjointRun,
  AnalysisPool,
} from "@computational-biology-aachen/mxlweb-core/analysis";
import type {
  TreeRequest,
  TreeResult,
} from "@computational-biology-aachen/mxlweb-core/backends/wasm/opTree";
import type { TreeAdjointRequest } from "@computational-biology-aachen/mxlweb-core/backends/wasm/treeAdjoint";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  batchedJob,
  createAnalysisRunner,
  INTERRUPTED_ERROR,
  TIMEOUT_ERROR,
  type Job,
  type RunError,
} from "../src/lib/analysisRunner";

/** A pool whose calls resolve only when the test says so. */
function fakePools() {
  const pools: Array<{
    pool: AnalysisPool;
    calls: Array<{
      tag: string;
      resolve(v: string): void;
      reject(e: Error): void;
    }>;
    terminated: boolean;
  }> = [];
  const createPool = () => {
    const calls: Array<{
      tag: string;
      resolve(v: string): void;
      reject(e: Error): void;
    }> = [];
    const entry = {
      calls,
      terminated: false,
      pool: {
        concurrency: 2,
        runTree: (req: TreeRequest) =>
          new Promise<TreeResult>((resolve, reject) => {
            if (entry.terminated) return reject(new Error("Cancelled"));
            calls.push({
              tag: (req as unknown as { opName: string }).opName,
              resolve: (v) => resolve(v as unknown as TreeResult),
              reject,
            });
          }),
        runAdjoint: (req: TreeRequest) =>
          new Promise<AdjointRun>((resolve, reject) => {
            calls.push({
              tag: (req as unknown as { opName: string }).opName,
              resolve: (v) => resolve(v as unknown as AdjointRun),
              reject,
            });
          }),
        terminate() {
          entry.terminated = true;
          for (const c of calls) c.reject(new Error("Cancelled"));
        },
      } as AnalysisPool,
    };
    pools.push(entry);
    return entry.pool;
  };
  return { pools, createPool };
}

/** A job doing one pool call tagged `tag`, resolving to its value. */
const job = (tag: string): Job<string> => ({
  run: ({ pool }) =>
    pool.runTree({
      opName: tag,
    } as unknown as TreeRequest) as unknown as Promise<string>,
});

function recorder() {
  const results: string[] = [];
  const errors: RunError[] = [];
  return {
    results,
    errors,
    handlers: (timeoutInSeconds = 10) => ({
      timeoutInSeconds,
      onResult: (r: string) => results.push(r),
      onError: (e: RunError) => errors.push(e),
    }),
  };
}

describe("analysisRunner", () => {
  beforeEach(() =>
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }),
  );
  afterEach(() => vi.useRealTimers());

  const tick = async () => {
    await vi.advanceTimersByTimeAsync(0);
  };

  it("creates the pool lazily and reuses it", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    expect(pools).toHaveLength(0);
    const rec = recorder();
    runner.run(0, job("a"), rec.handlers());
    runner.run(1, job("b"), rec.handlers());
    expect(pools).toHaveLength(1);
    expect(pools[0].calls.map((c) => c.tag)).toEqual(["a", "b"]);
    runner.dispose();
    expect(pools[0].terminated).toBe(true);
  });

  it("coalesces: one in flight, the latest pending, older pending dropped", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const rec = recorder();
    runner.run(0, job("1"), rec.handlers());
    runner.run(0, job("2"), rec.handlers());
    runner.run(0, job("3"), rec.handlers());
    const calls = pools[0].calls;
    expect(calls.map((c) => c.tag)).toEqual(["1"]);
    calls[0].resolve("r1");
    await tick();
    expect(rec.results).toEqual([]); // superseded
    expect(calls.map((c) => c.tag)).toEqual(["1", "3"]);
    calls[1].resolve("r3");
    await tick();
    expect(rec.results).toEqual(["r3"]);
    expect(calls).toHaveLength(2);
  });

  it("adjoint calls are timed and superseded as the others", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const adjoint = (tag: string): Job<string> => ({
      run: ({ pool }) =>
        pool.runAdjoint({ opName: tag } as unknown as TreeAdjointRequest, {
          observables: [],
          scenarioOf: [],
          cotangents: {},
        }) as unknown as Promise<string>,
    });
    const rec = recorder();
    runner.run(0, adjoint("1"), rec.handlers(1));
    runner.run(0, adjoint("2"), rec.handlers(1));
    pools[0].calls[0].resolve("r1");
    await tick();
    expect(rec.results).toEqual([]);
    expect(pools[0].calls.map((c) => c.tag)).toEqual(["1", "2"]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(rec.errors).toEqual([TIMEOUT_ERROR]);
    expect(pools[0].terminated).toBe(true);
  });

  it("a timeout errors the run, recycles the pool and resubmits the others once", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const slow = recorder();
    const other = recorder();
    runner.run(0, job("slow"), slow.handlers(1));
    runner.run(1, job("other"), other.handlers(10));
    await vi.advanceTimersByTimeAsync(1000);
    expect(slow.errors).toEqual([TIMEOUT_ERROR]);
    expect(pools[0].terminated).toBe(true);
    expect(pools).toHaveLength(2);
    expect(pools[1].calls.map((c) => c.tag)).toEqual(["other"]);
    expect(other.errors).toEqual([]);
    pools[1].calls[0].resolve("done");
    await tick();
    expect(other.results).toEqual(["done"]);
    expect(slow.results).toEqual([]);
  });

  it("a timeout drops the interrupted runs' queued calls and timers", async () => {
    const { pools, createPool } = fakePools(); // two workers
    const runner = createAnalysisRunner(createPool);
    const killer = recorder();
    const victim = recorder();
    const twoCalls: Job<string> = {
      run: async (ctx) =>
        (await Promise.all(["v1", "v2"].map((t) => job(t).run(ctx)))).join(),
    };
    runner.run(0, job("killer"), killer.handlers(8));
    runner.run(1, twoCalls, victim.handlers(10)); // v2 waits for a worker
    expect(pools[0].calls.map((c) => c.tag)).toEqual(["killer", "v1"]);
    await vi.advanceTimersByTimeAsync(8000);
    expect(killer.errors).toEqual([TIMEOUT_ERROR]);
    // once each: the resubmitted run's calls only
    expect(pools[1].calls.map((c) => c.tag)).toEqual(["v1", "v2"]);
    // the interrupted run's timer would fire here
    await vi.advanceTimersByTimeAsync(9000);
    expect(pools).toHaveLength(2);
    expect(pools[1].terminated).toBe(false);
    pools[1].calls[0].resolve("a");
    pools[1].calls[1].resolve("b");
    await tick();
    expect(victim.results).toEqual(["a,b"]);
    expect(victim.errors).toEqual([]);
  });

  it("a second interrupting timeout errors the resubmitted run", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const a = recorder();
    const b = recorder();
    const victim = recorder();
    runner.run(2, job("victim"), victim.handlers(100));
    runner.run(0, job("a"), a.handlers(1));
    await vi.advanceTimersByTimeAsync(1000);
    expect(pools[1].calls.map((c) => c.tag)).toEqual(["victim"]);
    runner.run(1, job("b"), b.handlers(1));
    await vi.advanceTimersByTimeAsync(1000);
    expect(b.errors).toEqual([TIMEOUT_ERROR]);
    expect(victim.errors).toEqual([INTERRUPTED_ERROR]);
    // the pool is recreated lazily, by the next run
    expect(pools).toHaveLength(2);
    runner.run(2, job("victim2"), victim.handlers(100));
    expect(pools).toHaveLength(3);
  });

  it("a timed-out analysis starts its pending run on the new pool", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const rec = recorder();
    runner.run(0, job("1"), rec.handlers(1));
    runner.run(0, job("2"), rec.handlers(1));
    await vi.advanceTimersByTimeAsync(1000);
    expect(rec.errors).toEqual([]); // superseded
    expect(pools[1].calls.map((c) => c.tag)).toEqual(["2"]);
  });

  it("a superseded run's late error isn't shown, a superseded scan stops", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const rec = recorder();
    const partials: number[] = [];
    const scan = batchedJob(
      [0, 1, 2],
      1,
      (_batch, start, { pool }) =>
        pool.runTree({
          opName: `scan${start}`,
        } as unknown as TreeRequest) as unknown as Promise<string>,
    );
    runner.run(0, scan, {
      timeoutInSeconds: 10,
      onResult: () => rec.results.push("scan"),
      onError: (e) => rec.errors.push(e),
      onPartial: (p) => partials.push(p.start),
    });
    runner.run(0, job("2"), rec.handlers());
    const { calls } = pools[0];
    calls[0].resolve("late");
    await tick();
    expect(partials).toEqual([]);
    expect(calls.map((c) => c.tag)).toEqual(["scan0", "2"]);
    runner.run(0, job("3"), rec.handlers());
    calls[1].reject(new Error("late"));
    await tick();
    calls[2].resolve("r3");
    await tick();
    expect(rec.errors).toEqual([]);
    expect(rec.results).toEqual(["r3"]);
  });

  it("other errors are shown, without a retry or a new pool", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const rec = recorder();
    const other = recorder();
    runner.run(0, job("bad"), rec.handlers());
    runner.run(1, job("other"), other.handlers());
    pools[0].calls[0].reject(new Error("singular matrix"));
    await tick();
    expect(rec.errors).toEqual([{ message: "singular matrix", hints: [] }]);
    expect(pools).toHaveLength(1);
    expect(pools[0].terminated).toBe(false);
    expect(pools[0].calls.map((c) => c.tag)).toEqual(["bad", "other"]);
    runner.run(0, job("good"), rec.handlers());
    expect(pools[0].calls.map((c) => c.tag)).toEqual(["bad", "other", "good"]);
    expect(other.errors).toEqual([]);
  });

  it("a job that throws before any pool call errors", async () => {
    const { createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const rec = recorder();
    const broken: Job<string> = {
      run() {
        throw new Error("no such parameter");
      },
    };
    runner.run(0, broken, rec.handlers());
    await tick();
    expect(rec.errors).toEqual([{ message: "no such parameter", hints: [] }]);
  });

  it("time queued behind other analyses doesn't count, and isn't an interruption", async () => {
    const { pools, createPool } = fakePools(); // two workers
    const runner = createAnalysisRunner(createPool);
    const queued = recorder();
    const slow = recorder();
    const killer = recorder();
    runner.run(0, job("slow"), slow.handlers(100));
    runner.run(1, job("killer"), killer.handlers(5));
    runner.run(2, job("queued"), queued.handlers(1));
    await vi.advanceTimersByTimeAsync(4000);
    expect(pools[0].calls.map((c) => c.tag)).toEqual(["slow", "killer"]);
    expect(queued.errors).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(killer.errors).toEqual([TIMEOUT_ERROR]);
    // "queued" never ran on the old pool: started, not resubmitted
    expect(pools[1].calls.map((c) => c.tag).toSorted()).toEqual([
      "queued",
      "slow",
    ]);
    runner.run(1, job("killer2"), killer.handlers(0.5));
    pools[1].calls.find((c) => c.tag === "slow")!.resolve("done");
    await tick();
    await vi.advanceTimersByTimeAsync(500);
    expect(killer.errors).toHaveLength(2);
    // interrupted for the first time: resubmitted
    expect(queued.errors).toEqual([]);
    expect(pools[2].calls.map((c) => c.tag)).toEqual(["queued"]);
  });

  it("a cancelled run that hangs still frees its worker", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const rec = recorder();
    runner.run(0, job("hangs"), rec.handlers(1));
    runner.cancel(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(pools[0].terminated).toBe(true);
    expect(rec.errors).toEqual([]);
  });

  it("a batched scan keeps the finished points on a timeout", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const partials: Array<{ start: number; value: string }> = [];
    const errors: RunError[] = [];
    const items = Array.from({ length: 40 }, (_, i) => i);
    const scan = batchedJob(
      items,
      16,
      (batch, start, { pool }) =>
        pool.runTree({
          opName: `${start}:${batch.length}`,
        } as unknown as TreeRequest) as unknown as Promise<string>,
    );
    runner.run(0, scan, {
      timeoutInSeconds: 1,
      onResult: () => {
        throw new Error("must not finish");
      },
      onError: (e) => errors.push(e),
      onPartial: (p) => partials.push(p),
    });
    pools[0].calls[0].resolve("b0");
    await tick();
    pools[0].calls[1].resolve("b1");
    await tick();
    expect(pools[0].calls.map((c) => c.tag)).toEqual(["0:16", "16:16", "32:8"]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(errors).toEqual([TIMEOUT_ERROR]);
    expect(partials).toEqual([
      { start: 0, value: "b0" },
      { start: 16, value: "b1" },
    ]);
  });

  it("a resubmitted batched scan continues with the unfinished batches", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const partials: number[] = [];
    let result: string[] = [];
    const scan = batchedJob(
      [0, 1, 2],
      1,
      (_batch, start, { pool }) =>
        pool.runTree({
          opName: String(start),
        } as unknown as TreeRequest) as unknown as Promise<string>,
    );
    runner.run(0, scan, {
      timeoutInSeconds: 100,
      onResult: (r) => (result = r),
      onError: () => {},
      onPartial: (p) => partials.push(p.start),
    });
    runner.run(1, job("killer"), recorder().handlers(1));
    pools[0].calls[0].resolve("p0");
    await tick();
    await vi.advanceTimersByTimeAsync(1000);
    expect(pools[1].calls.map((c) => c.tag)).toEqual(["1"]);
    pools[1].calls[0].resolve("p1");
    await tick();
    pools[1].calls[1].resolve("p2");
    await tick();
    expect(partials).toEqual([0, 1, 2]);
    expect(result).toEqual(["p0", "p1", "p2"]);
  });

  it("ignores results after cancel", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const rec = recorder();
    runner.run(0, job("a"), rec.handlers());
    runner.cancel(0);
    pools[0].calls[0].resolve("late");
    await tick();
    expect(rec.results).toEqual([]);
  });

  it("leaving the page mid-run terminates the pool and reports nothing", async () => {
    const { pools, createPool } = fakePools();
    const runner = createAnalysisRunner(createPool);
    const rec = recorder();
    runner.run(0, job("a"), rec.handlers(1));
    runner.run(0, job("a2"), rec.handlers(1));
    runner.run(1, job("b"), rec.handlers(1));
    runner.run(2, job("queued"), rec.handlers(1));
    runner.dispose();
    expect(pools[0].terminated).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    runner.run(3, job("c"), rec.handlers(1));
    await tick();
    expect(rec.results).toEqual([]);
    expect(rec.errors).toEqual([]);
    expect(pools).toHaveLength(1);
  });
});
