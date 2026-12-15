import type { AnalysisPool } from "@computational-biology-aachen/mxlweb-core/analysis";

/** One worker's pool; `onCrash` is called once its worker is gone. */
export type CreateWorker = (onCrash: () => void) => AnalysisPool;

type Slot = { worker?: AnalysisPool; active: number };

/**
 * An analysis pool of `size` workers that outlives a crashed one. Each worker
 * is a pool of its own, created on its first call: a crash rejects only the
 * call that worker ran, and the slot's next call gets a new worker. A call is
 * never repeated here, so a worker that always crashes doesn't loop.
 */
export function createPagePoolOf(
  size: number,
  createWorker: CreateWorker,
): AnalysisPool {
  const slots: Slot[] = Array.from({ length: size }, () => ({ active: 0 }));
  let terminated = false;

  const call = async <T>(
    fn: (worker: AnalysisPool) => Promise<T>,
  ): Promise<T> => {
    if (terminated) throw new Error("Cancelled");
    // `concurrency` keeps callers to one call per worker
    const slot = slots.reduce((a, b) => (b.active < a.active ? b : a));
    if (!slot.worker) {
      const worker = createWorker(() => {
        worker.terminate();
        if (slot.worker === worker) slot.worker = undefined;
      });
      slot.worker = worker;
    }
    slot.active++;
    try {
      return await fn(slot.worker);
    } finally {
      slot.active--;
    }
  };

  return {
    concurrency: size,
    runTree: (req) => call((worker) => worker.runTree(req)),
    runAdjoint: (req, cot) => call((worker) => worker.runAdjoint(req, cot)),
    terminate() {
      terminated = true;
      for (const { worker } of slots) worker?.terminate();
    },
  };
}
