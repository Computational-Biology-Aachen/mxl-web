/** The page's pool on fake workers, under the runner: worker crashes. */
import type { AnalysisPool } from "@computational-biology-aachen/mxlweb-core/analysis";
import type {
  TreeRequest,
  TreeResult,
} from "@computational-biology-aachen/mxlweb-core/backends/wasm/opTree";
import { describe, expect, it, vi } from "vitest";
import { createAnalysisRunner, type Job } from "../src/lib/analysisRunner";
import { createPagePoolOf } from "../src/lib/pagePool";

const CRASH = "A simulation worker crashed";

/** Workers whose call ends, or which crash, only when the test says so. */
function fakeWorkers() {
  const workers: Array<{
    tag?: string;
    terminated: boolean;
    resolve(v: string): void;
    crash(): void;
  }> = [];
  const createWorker = (onCrash: () => void): AnalysisPool => {
    let reject: (e: Error) => void = () => {};
    const worker: (typeof workers)[number] = {
      terminated: false,
      resolve: () => {},
      crash() {
        reject(new Error(CRASH));
        onCrash();
      },
    };
    workers.push(worker);
    return {
      concurrency: 1,
      runTree: (req: TreeRequest) =>
        new Promise<TreeResult>((res, rej) => {
          worker.tag = (req as unknown as { opName: string }).opName;
          worker.resolve = (v) => res(v as unknown as TreeResult);
          reject = rej;
        }),
      terminate() {
        worker.terminated = true;
        reject(new Error("Cancelled"));
      },
    } as AnalysisPool;
  };
  return { workers, createWorker };
}

const job = (tag: string): Job<string> => ({
  run: ({ pool }) =>
    pool.runTree({
      opName: tag,
    } as unknown as TreeRequest) as unknown as Promise<string>,
});

function setup() {
  const { workers, createWorker } = fakeWorkers();
  const runner = createAnalysisRunner(() => createPagePoolOf(2, createWorker));
  const log: string[] = [];
  const run = (key: number, tag: string) =>
    runner.run(key, job(tag), {
      timeoutInSeconds: 10,
      onResult: (r) => log.push(`${key}: ${r}`),
      onError: (e) => log.push(`${key}: ${e.message}`),
    });
  return { workers, runner, log, run };
}

describe("a worker crash", () => {
  it("errors its analysis alone, and the worker is replaced", async () => {
    const { workers, log, run } = setup();
    run(0, "bad");
    run(1, "other");
    run(2, "queued");
    expect(workers.map((w) => w.tag)).toEqual(["bad", "other"]);
    workers[0].crash();
    await vi.waitFor(() => expect(workers).toHaveLength(3));
    expect(log).toEqual([`0: ${CRASH}`]);
    expect(workers.map((w) => w.terminated)).toEqual([true, false, false]);
    expect(workers[2].tag).toBe("queued");
    workers[1].resolve("other done");
    workers[2].resolve("queued done");
    await vi.waitFor(() => expect(log).toHaveLength(3));
    expect(log.slice(1).sort()).toEqual(["1: other done", "2: queued done"]);
  });

  it("doesn't loop when the new worker crashes too", async () => {
    const { workers, log, run } = setup();
    run(0, "bad");
    workers[0].crash();
    await vi.waitFor(() => expect(log).toHaveLength(1));
    expect(workers).toHaveLength(1); // nothing is retried
    run(0, "bad again");
    expect(workers).toHaveLength(2);
    workers[1].crash();
    await vi.waitFor(() => expect(log).toHaveLength(2));
    expect(log).toEqual([`0: ${CRASH}`, `0: ${CRASH}`]);
    expect(workers).toHaveLength(2);
  });

  it("of an idle worker is replaced by the next call", async () => {
    const { workers, log, run } = setup();
    run(0, "a");
    workers[0].resolve("done");
    await vi.waitFor(() => expect(log).toEqual(["0: done"]));
    workers[0].crash();
    run(0, "b");
    expect(workers.map((w) => w.tag)).toEqual(["a", "b"]);
  });

  it("leaving the page terminates every worker", () => {
    const { workers, runner, run } = setup();
    run(0, "a");
    run(1, "b");
    runner.dispose();
    expect(workers.map((w) => w.terminated)).toEqual([true, true]);
  });
});
