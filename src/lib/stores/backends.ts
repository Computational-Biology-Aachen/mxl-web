import { browser } from "$app/env";
import { resolve } from "$app/paths";
import {
  createAnalysisPool,
  type AnalysisPool,
} from "@computational-biology-aachen/mxlweb-core/analysis";
import {
  setWorkerBasePath,
  WorkerPool,
  type SimulationBackend,
} from "@computational-biology-aachen/mxlweb-core/workers";

import { createPagePoolOf } from "../pagePool";

import wasmWorkerUrlString from "@computational-biology-aachen/mxlweb-core/backends/wasm/wasmWorker.ts?worker&url";

// Must run before the first worker is created: every worker is handed this
// base path on __INIT__ to locate its Emscripten runtime under /wasm/.
setWorkerBasePath(resolve("/"));

const wasmWorkerUrl = browser
  ? new URL(wasmWorkerUrlString, import.meta.url)
  : new URL("http://localhost");

function once<T>(factory: () => T): () => T {
  let value: T | null = null;
  return () => {
    if (value === null) value = factory();
    return value;
  };
}

const getWasmPool = once(() => new WorkerPool(wasmWorkerUrl, 1));

/**
 * A fresh, caller-owned WASM worker pool — unlike the singleton above, not
 * memoized. Ensemble fitting (Fit.svelte, ADR 0006 §2.5) needs N preview
 * trajectories computed in parallel, one per ensemble member, which the
 * shared `wasmRadau5` pool (hardcoded to size 1, ADR 0004) would just
 * serialize; scoping a dedicated pool to the ensemble run's own lifetime
 * (created when it starts, `terminate()`d when it finishes or is cancelled)
 * keeps every other `wasmRadau5` consumer — single-model fitting included —
 * unaffected.
 */
export function createWasmPool(size: number): WorkerPool {
  return new WorkerPool(wasmWorkerUrl, size);
}

/**
 * A page's analysis pool (see `analysisRunner.ts`): the dashboards' runs on
 * the C op-tree executor, at most four workers. A crashed worker is replaced.
 */
export function createPagePool(): AnalysisPool {
  const size = Math.min(navigator.hardwareConcurrency || 2, 4);
  return createPagePoolOf(size, (onCrash) => {
    const workers = createWasmPool(1);
    const pool = createAnalysisPool(workers); // its handler rejects the call first
    workers.onError(onCrash);
    return pool;
  });
}

export type Backend = SimulationBackend;

function makeWasmBackend(method: string, label: string): Backend {
  return {
    id: `wasm-${method}`,
    label: `WASM / ${label}`,
    method,
    getPool: getWasmPool,
    buildRequest(model, { derivedSelection } = {}) {
      const { allDerived, selectDerived } =
        model.buildJsDerived(derivedSelection);
      return {
        rhsWat: model.buildWat(),
        events: model.buildWatEvents(),
        allDerivedFn: allDerived,
        selectDerivedFn: selectDerived,
        // getAllAddressableNames()/resolveAllAddressableValues(), not
        // getParameterNames()/resolveParameters(): buildJs()/buildWat()
        // compile against the merged parameters+nnWeights array
        // (ModelBuilderBase.lower()'s ir.parNames), so a model with an NN
        // block needs every weight/bias bound too, not just parameters —
        // otherwise every weight/bias binds to undefined, corrupting the
        // block's output (and, via dx/dt coupling, the whole trajectory).
        pars: model.resolveAllAddressableValues(),
        parNames: model.getAllAddressableNames(),
        method,
      };
    },
  };
}

export const wasmRadau5 = makeWasmBackend("radau5", "RADAU5");
export const wasmDop853 = makeWasmBackend("dop853", "DOP853");
export const wasmDopri5 = makeWasmBackend("dopri5", "DOPRI5");
export const wasmLsoda = makeWasmBackend("lsoda", "LSODA");
// SUNDIALS' CVODE runs in its own cvode.wasm, which the worker fetches only
// when one of these is first used.
export const wasmCvodeBdf = makeWasmBackend("cvode_bdf", "CVODE BDF");
export const wasmCvodeAdams = makeWasmBackend("cvode_adams", "CVODE Adams");

export const allBackends: Backend[] = [
  wasmRadau5,
  wasmDop853,
  wasmDopri5,
  wasmLsoda,
  wasmCvodeBdf,
  wasmCvodeAdams,
];

export const backends = {
  wasmRadau5,
  wasmDop853,
  wasmDopri5,
  wasmLsoda,
  wasmCvodeBdf,
  wasmCvodeAdams,
};
