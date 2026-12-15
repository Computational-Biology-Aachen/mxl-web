import { untrack } from "svelte";
import type { AnalysisEntry } from "./analyses";
import {
  errorOf,
  type AnalysisRunner,
  type Job,
  type RunError,
} from "./analysisRunner";

/**
 * Runs an analysis component's job on mount and whenever its entry or the
 * model version changes (nothing else does, see `analyses.ts`), and cancels it
 * on unmount. `start` resets the component and builds the job; if it throws,
 * the error goes to `onError` and an older run no longer reports.
 */
export function rerunAnalysis<R, P = never>({
  runner,
  entry,
  modelVersion,
  start,
  onError,
}: {
  runner: () => AnalysisRunner;
  entry: () => AnalysisEntry;
  modelVersion: () => number;
  start: () => {
    job: Job<R, P>;
    onResult: (result: R) => void;
    onPartial?: (value: P) => void;
  };
  onError: (err: RunError) => void;
}) {
  // By value: saving view settings also gives a new `entry` object
  const key = $derived(JSON.stringify(entry()));
  const id = $derived(entry().id);

  $effect(() => {
    void key;
    void modelVersion();
    untrack(() => {
      try {
        const { job, ...handlers } = start();
        const { timeoutInSeconds } = entry();
        runner().run(id, job, { timeoutInSeconds, onError, ...handlers });
      } catch (e) {
        runner().cancel(id);
        onError(errorOf(e));
      }
    });
  });

  $effect(() => {
    const current = id;
    return () => untrack(runner).cancel(current);
  });
}
