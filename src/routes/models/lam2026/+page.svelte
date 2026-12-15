<script lang="ts">
  import type { Analyses } from "#lib";
  import AnalysesDashboard from "#lib/AnalysesDashboard.svelte";
  import { SectionMain as Main } from "@computational-biology-aachen/design";
  import { initModel } from "./model";

  let analyses: Analyses = $state([
    {
      entry: {
        kind: "simulation",
        id: 0,
        method: "radau5",
        timeoutInSeconds: 30,
        tEnd: 100,
        nTimePoints: 500,
      },
      view: {
        title: "Time course",
        idx: 0,
        col: 1,
        span: 3,
        lineDisplay: "last",
      },
    },
  ]);
</script>

<svelte:head>
  <title>Lam 2026 - mxlweb</title>
</svelte:head>

<Main
  pad="tight"
  width="full"
>
  <AnalysesDashboard
    name="Lam 2026"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={false}
  >
    <h1>Lam 2026 model</h1>
  </AnalysesDashboard>
</Main>
