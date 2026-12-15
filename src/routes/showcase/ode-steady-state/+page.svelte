<script lang="ts">
  import type { Analyses } from "#lib";
  import AnalysesDashboard from "#lib/AnalysesDashboard.svelte";
  import { SectionMain as Main } from "@computational-biology-aachen/design";
  import { data } from "./data";
  import { initModel } from "./model";

  let analyses: Analyses = $state([
    {
      entry: {
        kind: "simulation",
        id: 0,
        method: "radau5",
        timeoutInSeconds: 20,
        tEnd: 200,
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
        tEnd: 500,
        tolerance: 1e-6,
      },
      view: {
        title: "Dose response",
        idx: 1,
        span: 3,
        selectedKeys: ["mRNA", "protein"],
        lineDisplay: "current",
      },
    },
  ]);
</script>

<svelte:head>
  <title>ODE Fitting: Steady States - mxlweb</title>
</svelte:head>

<Main pad="tight">
  <AnalysesDashboard
    name="Inducible gene expression"
    initModel={initModel}
    bind:analyses={analyses}
    equationsOpen={true}
    fitPreset={{
      csv: data,
      dataKind: "steadyState",
      fit: ["K_ind", "v_max"],
    }}
  >
    <h1>ODE fitting: steady states</h1>
    <p>
      Often only the end point of an experiment is measured: the steady state a
      system settles into under each of several conditions. Here, an inducer
      switches on transcription of a gene through a Hill function; mRNA and
      protein were measured once they had settled, at nine inducer
      concentrations — a dose-response curve.
    </p>
    <p>
      In a steady-state fit, every row of the data is one condition. Columns
      named after a parameter (<code>inducer</code>) set that parameter for the
      row; the rest are observations. Each condition is integrated from the
      initial state until it stops changing, and those steady states are
      compared against the data. Open "Fit" to see the mapping: the
      half-activation constant <code>K_ind</code> (starting at 5, true value 2)
      and the maximal transcription rate <code>v_max</code> (starting at 1, true value
      1.5) are selected for fitting.
    </p>
  </AnalysesDashboard>
</Main>
