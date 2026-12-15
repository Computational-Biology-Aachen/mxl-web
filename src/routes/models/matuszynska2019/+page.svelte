<script lang="ts">
  import type { Analyses } from "#lib";
  import AnalysesDashboard from "#lib/AnalysesDashboard.svelte";
  import type { PamGroup } from "#lib/protocol.js";
  import { SectionMain as Main } from "@computational-biology-aachen/design";
  import { initModel } from "./model";

  const defaultPamProtocol: PamGroup[] = [
    {
      steps: [
        { pfd: 100, duration: 9.2 },
        { pfd: 5000, duration: 0.8 },
      ],
      repetitions: 3,
    },
    {
      steps: [
        { pfd: 500, duration: 9.2 },
        { pfd: 5000, duration: 0.8 },
      ],
      repetitions: 3,
    },
    {
      steps: [
        { pfd: 100, duration: 9.2 },
        { pfd: 5000, duration: 0.8 },
      ],
      repetitions: 3,
    },
  ];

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
    {
      entry: {
        kind: "pam",
        id: 1,
        method: "radau5",
        timeoutInSeconds: 120,
        ppfdKey: "PPFD",
        pamProtocol: defaultPamProtocol,
        nTimePoints: 100,
      },
      view: {
        title: "PAM Fluorescence",
        idx: 1,
        col: 4,
        span: 3,
        showDerived: true,
        selectedKeys: ["GAP", "ATP"],
        normalizedKeys: ["GAP", "ATP"],
        lineDisplay: "last",
      },
    },
  ]);
</script>

<svelte:head>
  <title>Matuszyńska 2019 - mxlweb</title>
</svelte:head>

<Main
  pad="tight"
  width="full"
>
  <AnalysesDashboard
    name="Matuszyńska 2019"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={false}
  >
    <h1>Matuszyńska 2019 model</h1>
    <p>
      The Matuszyńska 2019 model is a supply–demand model of photosynthesis that
      merges two previously developed models — a photosynthetic electron
      transport chain model originally built for non-photochemical quenching,
      and a dynamic Calvin–Benson–Bassham cycle model for C3 carbon fixation —
      into a single ODE system.
    </p>
    <p>
      It is used to study how the energy and redox supplied by the light
      reactions matches downstream demand, and notably illustrates the dark
      stand-by mode the cycle requires in order to restart carbon fixation after
      dark–light transitions.
    </p>
  </AnalysesDashboard>
</Main>
