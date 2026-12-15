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
        timeoutInSeconds: 30,
        tEnd: 100,
        nTimePoints: 500,
      },
      view: {
        title: "Time course",
        idx: 0,
        col: 1,
        span: 3,
        showDerived: true,
        selectedKeys: ["pH_lumen", "fluorescenceyield", "Zeaxanthin", "P700r"],
        lineDisplay: "last",
      },
    },
    {
      entry: {
        kind: "pam",
        id: 1,
        method: "radau5",
        timeoutInSeconds: 60,
        ppfdKey: "LightIntensity",
        fluoKey: "fluorescenceyield",
        pamProtocol: defaultPamProtocol,
        nTimePoints: 100,
      },
      view: {
        title: "PAM Fluorescence",
        idx: 1,
        col: 4,
        span: 3,
        showDerived: true,
        selectedKeys: ["fluorescenceyield"],
        normalizedKeys: ["fluorescenceyield"],
        lineDisplay: "last",
      },
    },
  ]);
</script>

<svelte:head>
  <title>Zaks 2012 - mxlweb</title>
</svelte:head>

<Main
  pad="tight"
  width="full"
>
  <AnalysesDashboard
    name="Zaks 2012"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={false}
  >
    <h1>Zaks 2012 model</h1>
  </AnalysesDashboard>
</Main>
