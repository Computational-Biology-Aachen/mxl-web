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
        tEnd: 100,
        nTimePoints: 100,
      },
      view: {
        title: "Simulation",
        idx: 0,
        col: 1,
        span: 3,
        lineDisplay: "last",
      },
    },
  ]);
</script>

<svelte:head>
  <title>Lazar 1997 - mxlweb</title>
</svelte:head>

<Main
  pad="tight"
  width="full"
>
  <AnalysesDashboard
    name="Lazar 1997"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={false}
  >
    <h1>Lazar 1997 model</h1>
    <p>
      The Lazár 1997 model is a mathematical description of chlorophyll
      <i>a</i> fluorescence induction in plants, built to capture how herbicides alter
      the fluorescence transient. It represents photosystem II as a network of fifteen
      redox and protonation states whose interconversions reproduce the characteristic
      rise of the fluorescence signal.
    </p>
    <p>
      By blocking electron transport at specific steps, PSII-targeting
      herbicides reshape this transient, and the model allows their effect on
      the fluorescence induction curve to be studied in silico.
    </p>
  </AnalysesDashboard>
</Main>
