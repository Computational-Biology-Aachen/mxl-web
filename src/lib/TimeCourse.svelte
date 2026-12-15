<!--
 @component
 Time course (simulation over time). Re-runs when its entry or the model
 version changes; view settings only re-draw.
-->

<script lang="ts">
  import { LineChart } from "@computational-biology-aachen/design";
  import type { ModelBuilderBase } from "@computational-biology-aachen/mxlweb-core";
  import { SimErrDisplay } from "@computational-biology-aachen/mxlweb-core/fit";
  import {
    timeCourseJob,
    type SimulationEntry,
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
    entry: SimulationEntry;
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

  let lineData = $derived({
    labels: result.frame.time,
    datasets: lineDatasets(
      (name) => result.frame[name] ?? [],
      result.variables,
      result.derived,
      view,
      model.getDisplayNames(),
    ),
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
      lineDisplay={view.lineDisplay ?? "current"}
    />
  {/if}
</div>

<style>
  div {
    width: 100%;
  }
</style>
