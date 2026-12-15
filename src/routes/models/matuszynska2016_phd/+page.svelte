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
        timeoutInSeconds: 120,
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
        selectedKeys: ["pq_ox", "Fluo"],
        normalizedKeys: ["pq_ox", "Fluo"],
        lineDisplay: "last",
      },
    },
  ]);
</script>

<svelte:head>
  <title>Matuszyńska 2016 PhD - mxlweb</title>
</svelte:head>

<Main pad="tight">
  <AnalysesDashboard
    name="Matuszyńska 2016"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={false}
  >
    <h1>Matuszyńska 2016 PhD model</h1>
    <p>
      The Matuszyńska 2016 PhD model extends the NPQ model into a fuller
      chloroplast description by adding photosystem I electron transport (P700,
      ferredoxin, NADPH) and explicit lumenal pH dynamics. A carotenoid pool and
      LHC antenna switching couple photoprotection to the redox state of both
      photosystems.
    </p>
    <p>
      Like its predecessor it supports PAM fluorescence protocols, thereby
      linking the fast photoprotective response to the broader
      electron-transport state of the thylakoid.
    </p>
  </AnalysesDashboard>
</Main>
