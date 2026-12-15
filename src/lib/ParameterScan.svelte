<!--
 @component
 Parameter scan: the final value (or steady state) per parameter value,
 filled batch by batch. Re-runs when its entry or the model version changes;
 view settings only re-draw.
-->

<script lang="ts">
  import { LineChart } from "@computational-biology-aachen/design";
  import type { ModelBuilderBase } from "@computational-biology-aachen/mxlweb-core";
  import { SimErrDisplay } from "@computational-biology-aachen/mxlweb-core/fit";
  import {
    parameterScanJob,
    type ParameterScanEntry,
    type ScanPoint,
    type ViewSettings,
  } from "./analyses";
  import type { AnalysisRunner, RunError } from "./analysisRunner";
  import { lineDatasets } from "./chartData";
  import { rerunAnalysis } from "./rerun.svelte";

  let {
    model,
    modelVersion,
    entry,
    view,
    runner,
  }: {
    model: ModelBuilderBase;
    modelVersion: number;
    entry: ParameterScanEntry;
    view: ViewSettings;
    runner: AnalysisRunner;
  } = $props();

  type ScanState = {
    axis: number[];
    variables: string[];
    derived: string[];
    points: (ScanPoint | undefined)[];
  };

  let err = $state<RunError | undefined>(undefined);
  let running = $state(false);
  let scan = $state.raw<ScanState>({
    axis: [],
    variables: [],
    derived: [],
    points: [],
  });

  let fresh: (() => void) | undefined;

  rerunAnalysis({
    runner: () => runner,
    entry: () => entry,
    modelVersion: () => modelVersion,
    start: () => {
      err = undefined;
      running = true;
      const { job, axis, variables, derived } = parameterScanJob(entry, model);
      // The last scan stays up until this one has something to show
      fresh = () => {
        fresh = undefined;
        scan = {
          axis,
          variables,
          derived,
          points: axis.map(() => undefined),
        };
      };
      return {
        job,
        onPartial: ({ start, value }) => {
          fresh?.();
          const points = [...scan.points];
          points.splice(start, value.length, ...value);
          scan = { ...scan, points };
        },
        onResult: () => {
          fresh?.();
          running = false;
        },
      };
    },
    onError: (e) => {
      fresh?.();
      err = e;
      running = false;
    },
  });

  let completedCount = $derived(scan.points.filter((p) => p).length);
  let failedCount = $derived(
    scan.points.filter((p) => p?.status === "failed").length,
  );

  let lineData = $derived.by(() => {
    const names = [...scan.variables, ...scan.derived];
    const column = (name: string) => {
      const j = names.indexOf(name);
      return scan.points.map((p) => p?.values[j] ?? NaN);
    };
    return {
      labels: scan.axis,
      datasets: lineDatasets(
        column,
        scan.variables,
        scan.derived,
        view,
        model.getDisplayNames(),
      ),
    };
  });
</script>

<div id="chart">
  {#if err}
    <SimErrDisplay err={err} />
  {/if}
  {#if !err || completedCount > 0}
    {#if running || completedCount < scan.axis.length || failedCount > 0}
      <div class="loading-container">
        {#if running}
          <div class="spinner"></div>
        {/if}
        <span class="counter">
          {completedCount} / {scan.axis.length} finished
          {#if failedCount > 0}
            &nbsp;&middot;&nbsp;<span class="failed">
              {failedCount} did not converge
            </span>
          {/if}
        </span>
      </div>
    {/if}
    <LineChart
      data={lineData}
      loading={false}
      xMin={view.xMin ?? entry.min}
      xMax={view.xMax}
      yMin={view.yMin}
      yMax={view.yMax}
      xLabel={entry.parameter}
      yLabel="Steady-state value"
      lineDisplay={view.lineDisplay ?? "current"}
    />
  {/if}
</div>

<style>
  #chart {
    width: 100%;
  }

  .counter {
    color: var(--color-text-muted, #888);
    font-size: 0.85rem;
  }

  .failed {
    color: var(--color-warning);
  }

  .loading-container {
    display: flex;
    flex-direction: row;
    justify-content: left;
    align-items: center;
    gap: 1rem;
    height: 40px;
  }

  .spinner {
    animation: spin 1s linear infinite;
    border: 3px solid rgba(0, 0, 0, 0.1);
    border-top-color: currentColor;
    border-radius: var(--radius-full);
    width: 40px;
    height: 40px;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation: pulse 1.5s ease-in-out infinite;
    }
  }

  @keyframes pulse {
    0%,
    100% {
      opacity: 0.3;
    }
    50% {
      opacity: 1;
    }
  }
</style>
