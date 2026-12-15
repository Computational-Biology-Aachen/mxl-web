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
        timeoutInSeconds: 20,
        tEnd: 5,
        nTimePoints: 100,
      },
      view: {
        title: "Time course",
        idx: 0,
        col: 1,
        span: 6,
        lineDisplay: "last",
      },
    },
  ]);
</script>

<svelte:head>
  <title>Population Dynamics - mxlweb</title>
</svelte:head>

<Main pad="tight">
  <AnalysesDashboard
    name="Population Dynamics"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={true}
  >
    <h1>Population dynamics</h1>
    <p>
      This model describes the population dynamics of an <i>E. coli</i> /
      <i>C. glutamicum</i> co-culture as a two-species competition with
      Monod-type growth. Each species grows according to its substrate affinity
      and maximum growth rate, and <i>C. glutamicum</i> additionally carries a density-dependent
      death term.
    </p>
    <p>
      It is a simpler precursor to the dynamic enterobactin model, with no
      shared siderophore variable, and illustrates the baseline competition
      dynamics of the two organisms.
    </p>
  </AnalysesDashboard>
</Main>
