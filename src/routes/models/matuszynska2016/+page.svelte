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
        nTimePoints: 500,
      },
      view: {
        title: "Simulation",
        idx: 0,
        col: 1,
        span: 3,
        showDerived: false,
        lineDisplay: "last",
      },
    },
    {
      entry: {
        kind: "pam",
        id: 1,
        method: "radau5",
        timeoutInSeconds: 60,
        ppfdKey: "PPFD",
        fluoKey: "Fluo",
        pamProtocol: defaultPamProtocol,
        nTimePoints: 100,
      },
      view: {
        title: "PAM Fluorescence",
        idx: 1,
        col: 4,
        span: 3,
        showDerived: true,
        selectedKeys: ["Fluo"],
        normalizedKeys: ["Fluo"],
        lineDisplay: "last",
      },
    },
  ]);
</script>

<svelte:head>
  <title>Matuszyńska 2016 - mxlweb</title>
</svelte:head>

<Main pad="tight">
  <AnalysesDashboard
    name="Matuszyńska 2016"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={false}
  >
    <h1>Matuszyńska 2016 model</h1>
    <p>
      The Matuszyńska 2016 NPQ model is an ODE model of photoprotection in plant
      photosystem II. It tracks the PSII open and closed states, the
      plastoquinone (PQ/PQH₂) redox pool, lumenal proton buffering, ATP
      synthesis, PsbS protonation and xanthophyll de-epoxidation (zeaxanthin
      formation) — the molecular machinery underlying non-photochemical
      quenching.
    </p>
    <p>
      The model can be run under PAM fluorescence protocols, reproducing the
      Fm/Fm′ quenching observed experimentally and linking the fast
      photoprotective response to the redox state of the electron transport
      chain.
    </p>
  </AnalysesDashboard>
</Main>
