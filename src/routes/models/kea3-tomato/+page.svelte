<script lang="ts">
  import type { Analyses } from "#lib";
  import AnalysesDashboard from "#lib/AnalysesDashboard.svelte";
  import scheme from "#lib/assets/tomato_KEA3.png?enhanced";
  import type { PamGroup } from "#lib/protocol.js";
  import { SectionMain as Main } from "@computational-biology-aachen/design";
  import { initModel } from "./model";

  const defaultPamProtocol: PamGroup[] = [
    {
      steps: [{ pfd: 10, duration: 30 }],
      repetitions: 1,
    },
    {
      steps: [
        { pfd: 5000, duration: 0.72 },
        { pfd: 200, duration: 29.28 },
      ],
      repetitions: 20,
    },
  ];

  // const defaultPamProtocol: PamGroup[] = [
  //   {
  //     steps: [{ pfd: 5000, duration: 0.72 }],
  //     repetitions: 1,
  //   },
  //   {
  //     steps: [
  //       { pfd: 200, duration: 29.28 },
  //       { pfd: 5000, duration: 0.72 },
  //     ],
  //     repetitions: 8,
  //   },
  //   {
  //     steps: [
  //       { pfd: 2000, duration: 29.28 },
  //       { pfd: 5000, duration: 0.72 },
  //       { pfd: 2000, duration: 29.28 },
  //       { pfd: 5000, duration: 0.72 },
  //       { pfd: 200, duration: 29.28 },
  //       { pfd: 5000, duration: 0.72 },
  //       { pfd: 200, duration: 29.28 },
  //       { pfd: 5000, duration: 0.72 },
  //       { pfd: 200, duration: 29.28 },
  //       { pfd: 5000, duration: 0.72 },
  //       { pfd: 200, duration: 29.28 },
  //       { pfd: 5000, duration: 0.72 },
  //       { pfd: 200, duration: 29.28 },
  //       { pfd: 5000, duration: 0.72 },
  //       { pfd: 200, duration: 29.28 },
  //       { pfd: 5000, duration: 0.72 },
  //       { pfd: 200, duration: 29.28 },
  //       { pfd: 5000, duration: 0.72 },
  //       { pfd: 200, duration: 29.28 },
  //       { pfd: 5000, duration: 0.72 },
  //     ],
  //     repetitions: 4,
  //   },
  //   {
  //     steps: [
  //       { pfd: 0, duration: 29.28 },
  //       { pfd: 5000, duration: 0.72 },
  //     ],
  //     repetitions: 10,
  //   },
  // ];

  let analyses: Analyses = $state([
    {
      entry: {
        kind: "pam",
        id: 0,
        method: "radau5",
        timeoutInSeconds: 500,
        ppfdKey: "PPFD",
        fluoKey: "Fluo",
        pamProtocol: defaultPamProtocol,
        nTimePoints: 100,
      },
      view: {
        title: "PAM Fluorescence - NPQ results",
        idx: 0,
        span: 3,
        showDerived: true,
        selectedKeys: ["Fluo", "NPQ"],
        normalizedKeys: ["Fluo", "NPQ"],
        lineDisplay: "first",
      },
    },
    {
      entry: {
        kind: "pam",
        id: 1,
        method: "radau5",
        timeoutInSeconds: 500,
        ppfdKey: "PPFD",
        pamProtocol: defaultPamProtocol,
        nTimePoints: 100,
      },
      view: {
        title: "qL",
        idx: 1,
        span: 3,
        showDerived: true,
        selectedKeys: ["qL"],
        normalizedKeys: ["qL"],
        lineDisplay: "first",
      },
    },
  ]);
</script>

<svelte:head>
  <title>KEA3 Tomato - mxlweb</title>
</svelte:head>

<Main pad="tight">
  <AnalysesDashboard
    name="KEA3 - tomato"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={false}
  >
    <h1>Tomato KEA3 model</h1>
    <p>
      The tomato KEA3 model is a non-photochemical quenching (NPQ) model adapted
      for tomato (<i>Solanum lycopersicum</i>) from the original Arabidopsis NPQ
      model. It tracks the photosystem II reaction-centre states, plastoquinone
      redox, lumenal proton and potassium balance, ATP synthesis, PsbS
      protonation and the xanthophyll cycle.
    </p>
    <p>
      The KEA3 K⁺/H⁺ antiporter shapes the proton motive force and thus the
      kinetics of photoprotection, and the model supports PAM fluorescence
      protocols to reproduce the resulting quenching dynamics.
    </p>
    <div class="centered">
      <enhanced:img
        src={scheme}
        alt="model-scheme"
        class="scheme-img"
      />
    </div>
  </AnalysesDashboard>
</Main>

<style>
  :global(.scheme-img) {
    width: 100%;
    max-width: 90rem;
  }

  .centered {
    display: flex;
    flex-direction: row;
    justify-content: center;
    align-items: center;
    width: 100%;
  }
</style>
