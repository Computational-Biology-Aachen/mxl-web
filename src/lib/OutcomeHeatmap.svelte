<!--
  @component

  Ecological outcome heatmap: for each point on a 2D grid of two parameter
  values, simulate the model to `entry.tEnd`, classify the final
  Public/Cheater/Private composition into one of six ecological outcomes
  (reproducing Steps 26-29 of the tripartite-ph model's source notebook,
  `Tripartite_environmental_model_analysis(without data).ipynb`), and render
  the grid via `CategoricalHeatmap`.

  Wired into `AnalysesDashboard` as the `"outcomeHeatmap"` entry kind
  (see `analyses.ts` and `OutcomeHeatmapEditor.svelte`) exactly like
  `TimeCourse`/`ParameterScan`: the two swept parameters, their ranges, step
  counts, and `tEnd` are user-editable, every other parameter/initial
  condition uses the live model's current value (whatever the sliders above
  are set to), and the grid re-runs on every slider commit. The grid runs as
  a scan on the page's analysis pool, in batches, so it fills as it goes.

  Unlike the other variants this still isn't fully generic: the
  classification itself reads fixed variable names
  ("PublicMetabolizer"/"Cheater"/"PrivateMetabolizer"), hardcoded to the
  tripartite-ph model specifically — the same way `PamEntry` is only
  meaningful for a model exposing PPFD/Fluo-like variables.
-->
<script lang="ts">
  import type { ModelBuilderBase } from "@computational-biology-aachen/mxlweb-core";
  import { SimErrDisplay } from "@computational-biology-aachen/mxlweb-core/fit";
  import { outcomeHeatmapJob, type OutcomeHeatmapEntry } from "./analyses";
  import type { AnalysisRunner, RunError } from "./analysisRunner";
  import CategoricalHeatmap from "./CategoricalHeatmap.svelte";
  import { rerunAnalysis } from "./rerun.svelte";
  import { linspace } from "./utils";

  let {
    model,
    modelVersion,
    entry,
    runner,
  }: {
    model: ModelBuilderBase;
    modelVersion: number;
    entry: OutcomeHeatmapEntry;
    runner: AnalysisRunner;
  } = $props();

  const OUTPUTS = ["PublicMetabolizer", "Cheater", "PrivateMetabolizer"];

  const COLLAPSE_FRACTION = 0.01;
  const DOMINANCE_FRACTION = 0.5;
  const COEXISTENCE_MIN_FRACTION = 0.05;

  type Category = { label: string; color: string };

  // Colors: DESIGN.md's "Categorical Outcome Series" (registered alongside
  // Extended Series rather than reusing it — Extended Series is scoped to
  // Fit.svelte's ensemble views only).
  const CATEGORIES: Category[] = [
    {
      label: "Tripartite community collapse (< 1% in any population)",
      color: "#d3d3d3",
    },
    { label: "Public dominance (≥ 50%)", color: "#008000" },
    { label: "Cheater dominance (≥ 50%)", color: "#000000" },
    { label: "Private dominance (≥ 50%)", color: "#ffa500" },
    {
      label: "Three-way coexistence (≥ 5% each, none ≥ 50%)",
      color: "#4169e1",
    },
    { label: "Unstable coexistence", color: "#708090" },
  ];
  const COLLAPSE = 0;
  const PUBLIC_DOMINANCE = 1;
  const CHEATER_DOMINANCE = 2;
  const PRIVATE_DOMINANCE = 3;
  const COEXISTENCE = 4;
  const UNSTABLE = 5;

  function classifyOutcome(p: number, c: number, m: number): number {
    const values = [p, c, m].map((v) => Math.max(v, 0));
    const total = values[0] + values[1] + values[2];
    if (total <= 0) return COLLAPSE;

    const fractions = values.map((v) => v / total);
    if (fractions.some((f) => f < COLLAPSE_FRACTION)) return COLLAPSE;

    const dominantIdx = fractions.indexOf(Math.max(...fractions));
    if (fractions[dominantIdx] >= DOMINANCE_FRACTION) {
      return [PUBLIC_DOMINANCE, CHEATER_DOMINANCE, PRIVATE_DOMINANCE][
        dominantIdx
      ];
    }

    if (fractions.every((f) => f >= COEXISTENCE_MIN_FRACTION)) {
      return COEXISTENCE;
    }
    return UNSTABLE;
  }

  let xValues = $derived(linspace(entry.xMin, entry.xMax, entry.xSteps));
  let yValues = $derived(linspace(entry.yMin, entry.yMax, entry.ySteps));
  let xLabel = $derived(
    model.parameters.get(entry.xParameter)?.displayName ?? entry.xParameter,
  );
  let yLabel = $derived(
    model.parameters.get(entry.yParameter)?.displayName ?? entry.yParameter,
  );

  let grid = $state.raw<(number | null)[][]>([]);
  let completedCount = $state(0);
  let erroredCount = $state(0);
  let running = $state(false);
  let err = $state<RunError | undefined>(undefined);

  rerunAnalysis({
    runner: () => runner,
    entry: () => entry,
    modelVersion: () => modelVersion,
    start: () => {
      const nx = xValues.length;
      grid = yValues.map(() => xValues.map(() => null));
      completedCount = 0;
      erroredCount = 0;
      err = undefined;
      running = true;
      return {
        job: outcomeHeatmapJob(entry, model, OUTPUTS),
        onPartial: ({ start, value }) => {
          const next = grid.map((row) => [...row]);
          value.forEach((finals, k) => {
            const i = Math.floor((start + k) / nx);
            const j = (start + k) % nx;
            if (finals.every(Number.isFinite)) {
              next[i][j] = classifyOutcome(finals[0], finals[1], finals[2]);
            } else {
              erroredCount++;
            }
          });
          completedCount += value.length;
          grid = next;
        },
        onResult: () => {
          running = false;
        },
      };
    },
    onError: (e) => {
      err = e;
      running = false;
    },
  });
</script>

<div class="heatmap-section">
  <p class="caption">
    Community outcome at t = {entry.tEnd} h
  </p>
  {#if err}
    <SimErrDisplay err={err} />
  {/if}
  <div class="progress">
    {#if running}
      <div class="spinner"></div>
    {/if}
    <span class="counter">
      {completedCount} / {xValues.length * yValues.length} finished
      {#if erroredCount > 0}
        &nbsp;&middot;&nbsp;<span class="errored">{erroredCount} errored</span>
      {/if}
    </span>
  </div>
  <CategoricalHeatmap
    grid={grid}
    xValues={xValues}
    yValues={yValues}
    categories={CATEGORIES}
    xLabel={xLabel}
    yLabel={yLabel}
  />
</div>

<style>
  .heatmap-section {
    width: 100%;
  }

  .caption {
    margin: 0 0 0.75rem;
    color: var(--color-text-muted, #666);
    font-size: 0.9rem;
  }

  .progress {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 1rem;
    margin-bottom: 0.75rem;
  }

  .counter {
    color: var(--color-text-muted, #888);
    font-size: 0.85rem;
  }

  .errored {
    color: var(--color-warning);
  }

  .spinner {
    animation: spin 1s linear infinite;
    border: 3px solid rgba(0, 0, 0, 0.1);
    border-top-color: currentColor;
    border-radius: var(--radius-full);
    width: 20px;
    height: 20px;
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
