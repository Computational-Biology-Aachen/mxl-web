<!--
 @component
 Pulse amplitude modulation (PAM) protocol simulation. Re-runs when its entry
 or the model version changes; view settings only re-draw.
-->

<script lang="ts">
  import {
    LineChart,
    type PhaseRegion,
  } from "@computational-biology-aachen/design";
  import type { ModelBuilderBase } from "@computational-biology-aachen/mxlweb-core";
  import { SimErrDisplay } from "@computational-biology-aachen/mxlweb-core/fit";
  import {
    computeNpq,
    findPeaks,
    interpolateAtIndices,
    normalizeToMax,
  } from "@computational-biology-aachen/mxlweb-core/pam";
  import {
    timeCourseJob,
    type PamEntry,
    type TimeCourse,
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
    entry: PamEntry;
    view: ViewSettings;
    runner: AnalysisRunner;
  } = $props();

  let loading = $state(true);
  let err = $state<RunError | undefined>(undefined);
  let result = $state.raw<TimeCourse>({
    frame: { time: [] },
    variables: [],
    derived: [],
  });

  rerunAnalysis({
    runner: () => runner,
    entry: () => entry,
    modelVersion: () => modelVersion,
    start: () => {
      loading = true;
      err = undefined;
      return {
        job: timeCourseJob(entry, model),
        onResult: (r) => {
          result = r;
          loading = false;
        },
      };
    },
    onError: (e) => {
      err = e;
      loading = false;
    },
  });

  let maxPFD = $derived(
    Math.max(0, ...entry.pamProtocol.flatMap((g) => g.steps.map((s) => s.pfd))),
  );

  function stepColor(pfd: number): string {
    if (pfd === 0) return "rgba(0,0,0,0.08)";
    const ratio = maxPFD > 0 ? pfd / maxPFD : 1;
    const alpha = (0.06 + ratio * 0.24).toFixed(2);
    return `rgba(255,200,0,${alpha})`;
  }

  let phaseRegions = $derived.by(() => {
    const regions: PhaseRegion[] = [];
    let t = 0;
    for (const group of entry.pamProtocol) {
      for (let i = 0; i < group.repetitions; i++) {
        for (const step of group.steps) {
          const end = t + step.duration;
          regions.push({ start: t, end, color: stepColor(step.pfd) });
          t = end;
        }
      }
    }
    return regions;
  });

  let lineData = $derived.by(() => {
    const { frame, variables, derived } = result;
    const datasets = lineDatasets(
      (name) => frame[name] ?? [],
      variables,
      derived,
      view,
      model.getDisplayNames(),
    );
    const fluo = entry.fluoKey ? frame[entry.fluoKey] : undefined;
    const showNpq = !view.selectedKeys || view.selectedKeys.includes("NPQ");
    if (view.showDerived && fluo && showNpq) {
      const fluoNorm = normalizeToMax(fluo);
      const peakIndices = findPeaks(fluoNorm, 0.2);
      datasets.push({
        label: "NPQ",
        data: interpolateAtIndices(
          peakIndices,
          computeNpq(fluoNorm, peakIndices),
          fluoNorm.length,
          "akima",
        ),
      });
    }
    return { labels: frame.time, datasets };
  });
</script>

<div>
  {#if err}
    <SimErrDisplay err={err} />
  {:else}
    <LineChart
      data={lineData}
      loading={loading}
      xMin={view.xMin}
      xMax={view.xMax}
      yMin={view.yMin}
      yMax={view.yMax}
      phases={phaseRegions}
      lineDisplay={view.lineDisplay ?? "current"}
    />
  {/if}
</div>

<style>
  div {
    width: 100%;
  }
</style>
