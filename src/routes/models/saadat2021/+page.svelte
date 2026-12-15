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
  <title>Saadat 2021 - mxlweb</title>
</svelte:head>

<Main
  pad="tight"
  width="full"
>
  <AnalysesDashboard
    name="Saadat 2021"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={false}
  >
    <h1>Saadat 2021 model</h1>
    <p>
      The Saadat 2021 model describes linear electron flow through photosystem I
      (PSI) in the chloroplast. Electrons pass from plastocyanin through P700
      and the iron–sulfur cluster FA to ferredoxin and on to NADPH, driven by
      light (PPFD) and governed by Nernst equilibrium potentials.
    </p>
    <p>
      The model also includes the Mehler reaction, in which O₂ is reduced at
      PSI, providing a focused, redox-resolved view of the PSI segment of the
      photosynthetic electron transport chain.
    </p>
  </AnalysesDashboard>
</Main>
