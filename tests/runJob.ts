/** Runs a dashboard job in node, on the C op-tree executor in-process. */
import {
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

/** Every method but CVODE, whose runtime is another WASM module. */
export async function nodeExecutor(): Promise<Executor> {
  const mod = await loadRadauNode();
  return wasmExecutor((req) =>
    runTree(mod, req, (wat) => compileModelNode(wat, mod)),
  );
}

export const runJob = <R, P>(
  job: Job<R, P>,
  executor: Executor,
  partial: (value: P) => void = () => {},
): Promise<R> =>
  job.run({ executor, concurrency: 1, pool: {} as AnalysisPool, partial });
