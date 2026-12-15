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
  <title>Li 2021 - mxlweb</title>
</svelte:head>

<Main
  pad="tight"
  width="full"
>
  <AnalysesDashboard
    name="Li 2021"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={false}
  >
    <h1>Li 2021 model</h1>
    <p>
      The Li 2021 model is a kinetic model of photosynthesis centred on ion
      fluxes across the thylakoid membrane and their effect on the proton motive
      force (pmf). Built upon the Davis 2017 model, it gives a detailed account
      of the pmf-generating reactions — water splitting at photosystem II and
      plastoquinone oxidation at cytochrome b6f — while representing other steps
      with minimal complexity.
    </p>
    <p>
      It adds two potassium and two chloride transport pathways to the thylakoid
      membrane and was validated against wild-type behaviour and several
      knockout mutants (VCCN1, CLCE, KEA3), making it a tool to dissect how ion
      fluxes regulate photosynthetic electron transport and photoprotection.
    </p>
  </AnalysesDashboard>
</Main>
