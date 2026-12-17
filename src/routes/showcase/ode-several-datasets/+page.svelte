<script lang="ts">
  import type { Analyses } from "#lib";
  import AnalysesDashboard from "#lib/AnalysesDashboard.svelte";
  import { SectionMain as Main } from "@computational-biology-aachen/design";
  import { datasets } from "./data";
  import { initModel } from "./model";

  let analyses: Analyses = $state([
    {
      entry: {
        kind: "simulation",
        id: 0,
        method: "radau5",
        timeoutInSeconds: 20,
        tEnd: 40,
        nTimePoints: 200,
      },
      view: {
        title: "Induction",
        idx: 0,
        col: 1,
        span: 3,
        showDerived: false,
        lineDisplay: "last",
      },
    },
    {
      entry: {
        kind: "parameterScan",
        id: 1,
        method: "radau5",
        timeoutInSeconds: 60,
        parameter: "inducer",
        min: 0,
        max: 32,
        steps: 33,
        mode: "finalValue",
        tEnd: 200,
        tolerance: 1e-6,
      },
      view: {
        title: "Dose response",
        idx: 1,
        span: 3,
        selectedKeys: ["P"],
        lineDisplay: "current",
      },
    },
  ]);
</script>

<svelte:head>
  <title>ODE Fitting: Several Datasets - mxlweb</title>
</svelte:head>

<Main pad="tight">
  <AnalysesDashboard
    name="Protein turnover"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={true}
    fitPreset={{ datasets, fit: ["k_syn", "k_deg"] }}
  >
    <h1>ODE fitting: several datasets</h1>
    <p>
      One experiment often can't determine every parameter of a model. Here, a
      protein is made at a rate that depends on an inducer, and degraded. Two
      experiments measured it, and each leaves something open:
    </p>
    <p>
      <strong>Washout.</strong> The inducer is removed and the protein decays.
      How fast it does fixes the degradation constant <code>k_deg</code>, but
      nothing is synthesised any more, so <code>k_syn</code> could be anything.
    </p>
    <p>
      <strong>Dose response.</strong> The protein's steady state at eight
      inducer levels fixes the ratio <code>k_syn / k_deg</code>: twice the
      synthesis with twice the degradation gives the same curve.
    </p>
    <p>
      Fitted together, they determine both. Open "Fit" to see the two datasets.
      Each has its own conditions: the washout sets
      <code>inducer</code> to 0 and starts from 36, the dose response takes
      <code>inducer</code> from its table. Both share the fitted parameters,
      which start at <code>k_syn</code> = 2 and <code>k_deg</code> = 0.5 (true values
      6 and 0.15). To see what one dataset leaves open, remove the other and run the
      fit again.
    </p>
  </AnalysesDashboard>
</Main>
