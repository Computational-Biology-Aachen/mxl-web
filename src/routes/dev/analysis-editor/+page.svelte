<script lang="ts">
  import type { Analysis, SimulationEntry } from "#lib";
  import { KineticModelBuilder } from "@computational-biology-aachen/mxlweb-core";
  import AnalysisEditor from "#lib/TimeCourseEditor.svelte";

  const model = new KineticModelBuilder();

  const analysis: Analysis<SimulationEntry> = {
    entry: {
      kind: "simulation",
      id: 0,
      method: "radau5",
      timeoutInSeconds: 10,
      tEnd: 1.0,
      nTimePoints: 100,
    },
    view: {
      title: "",
      idx: 0,
      span: 1,
      yMax: 20.0,
      lineDisplay: "current",
    },
  };
</script>

<svelte:head>
  <title>Analysis Editor - mxlweb</title>
</svelte:head>

<AnalysisEditor
  parent={analysis}
  model={model}
  onSave={() => null}
  popovertarget="/"
/>
