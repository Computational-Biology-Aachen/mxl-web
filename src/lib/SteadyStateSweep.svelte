<!--
 @component
 Steady-state sweep: a model's algebraic outputs across a range of one
 parameter axis. Closed-form evaluation by the analysis engine, without a
 solver or worker. Re-runs when its entry or the model changes; view settings
 only re-draw.
-->

<script lang="ts">
  import { LineChart } from "@computational-biology-aachen/design";
  import type { SteadyStateModelBuilder } from "@computational-biology-aachen/mxlweb-core";
  import {
    runSteadyStateSweep,
    type SteadyStateEntry,
    type SteadyStateSweep,
    type ViewSettings,
  } from "./analyses";
  import { errorOf } from "./analysisRunner";
  import { lineDatasets } from "./chartData";

  let {
    model,
    entry,
    view,
  }: {
    model: SteadyStateModelBuilder;
    entry: SteadyStateEntry;
    view: ViewSettings;
  } = $props();

  let err = $state<string | undefined>(undefined);
  let sweep = $state.raw<SteadyStateSweep>({
    axis: [],
    outputs: [],
    columns: {},
  });

  let entryKey = $derived(JSON.stringify(entry));

  $effect(() => {
    let stale = false;
    // The copy reads the whole model, so every edit and slider step re-runs
    runSteadyStateSweep(
      JSON.parse(entryKey) as SteadyStateEntry,
      model.clone(),
    ).then(
      (result) => {
        if (stale) return;
        sweep = result;
        err = undefined;
      },
      (e: unknown) => {
        if (!stale) err = errorOf(e).message;
      },
    );
    return () => {
      stale = true;
    };
  });

  let lineData = $derived({
    labels: sweep.axis,
    datasets: lineDatasets(
      (name) => sweep.columns[name],
      sweep.outputs,
      [],
      view,
      model.getDisplayNames(),
    ),
  });

  let axisLabel = $derived(
    model.getDisplayNames().get(entry.parameter) ?? entry.parameter,
  );
</script>

<div id="chart">
  {#if err}
    <p class="error">{err}</p>
  {:else}
    <LineChart
      data={lineData}
      loading={false}
      xMin={view.xMin}
      xMax={view.xMax}
      yMin={view.yMin}
      yMax={view.yMax}
      xLabel={axisLabel}
      yLabel="Output"
      lineDisplay={view.lineDisplay ?? "current"}
    />
  {/if}
</div>

<style>
  #chart {
    width: 100%;
  }

  .error {
    margin: 0;
    color: var(--color-warning);
    font-size: 0.875rem;
  }
</style>
