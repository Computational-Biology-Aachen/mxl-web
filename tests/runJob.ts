/** Runs a dashboard job in node, on the C op-tree executor in-process. */
import {
  runAdjoint,
  wasmExecutor,
  type AnalysisPool,
  type Executor,
} from "@computational-biology-aachen/mxlweb-core/analysis";
import {
  compileModelNode,
  loadRadauNode,
} from "@computational-biology-aachen/mxlweb-core/backends/wasm/node";
import { runTree } from "@computational-biology-aachen/mxlweb-core/backends/wasm/opTree";
import type { Job } from "../src/lib/analysisRunner";

/** A pool running its calls in-process: every method but CVODE, whose runtime is another WASM module. */
export async function nodePool(): Promise<AnalysisPool> {
  const mod = await loadRadauNode();
  const compile = (wat: string) => compileModelNode(wat, mod);
  return {
    concurrency: 1,
    runTree: (req) => runTree(mod, req, compile),
    runAdjoint: (req, cot) => runAdjoint(mod, req, cot, compile),
    terminate() {},
  };
}

export const nodeExecutor = async (): Promise<Executor> =>
  wasmExecutor((await nodePool()).runTree);

export const runJob = <R, P>(
  job: Job<R, P>,
  executor: Executor,
  partial: (value: P) => void = () => {},
): Promise<R> =>
  job.run({ executor, concurrency: 1, pool: {} as AnalysisPool, partial });

/** As {@link runJob}, for a job that calls the pool itself. */
export const runPoolJob = <R>(job: Job<R>, pool: AnalysisPool): Promise<R> =>
  job.run({
    pool,
    executor: wasmExecutor(pool.runTree),
    concurrency: pool.concurrency,
    partial: () => {},
  });
