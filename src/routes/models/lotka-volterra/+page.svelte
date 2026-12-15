<script lang="ts">
  import type { Analyses } from "#lib";
  import AnalysesDashboard from "#lib/AnalysesDashboard.svelte";
  import scheme from "#lib/assets/lotka-volterra-scheme.png";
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
        title: "Short Simulation",
        idx: 0,
        col: 1,
        span: 3,
        showDerived: false,
        lineDisplay: "last",
      },
    },
    {
      entry: {
        kind: "simulation",
        id: 1,
        method: "radau5",
        timeoutInSeconds: 20,
        tEnd: 200,
        nTimePoints: 500,
      },
      view: {
        title: "Extended Simulation",
        idx: 1,
        col: 4,
        span: 3,
        showDerived: true,
        lineDisplay: "last",
      },
    },
  ]);
</script>

<svelte:head>
  <title>Lotka-Volterra - mxlweb</title>
</svelte:head>

<Main pad="tight">
  <AnalysesDashboard
    name="Lotka-Volterra"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={true}
  >
    <h1>Lotka Volterra model</h1>
    <p>
      The Lotka-Volterra equations, developed in the 1920s by Alfred Lotka and
      Vito Volterra representing the cyclic, phase-shifted population dynamics
      between a predator and its prey.
    </p>
    <div class="centered">
      <img
        src={scheme}
        alt="Diagram of the Lotka-Volterra predator-prey model: prey growth, predation, and predator mortality rates between prey and predator population densities"
        loading="lazy"
        decoding="async"
      />
    </div>
  </AnalysesDashboard>
</Main>

<style>
  img {
    max-width: min(90rem, 100%);
    max-height: 25rem;
  }

  .centered {
    display: flex;
    flex-direction: row;
    justify-content: center;
    align-items: center;
    width: 100%;
  }
</style>
