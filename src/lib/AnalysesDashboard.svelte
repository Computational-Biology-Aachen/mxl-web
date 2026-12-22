<script lang="ts">
  import { resolve } from "$app/paths";
  import {
    backends,
    createPagePool,
    createWasmPool,
    type Analyses,
    type Analysis,
  } from "#lib";
  import { createAnalysisRunner } from "./analysisRunner";
  import {
    Fit,
    type FitPreset,
  } from "@computational-biology-aachen/mxlweb-core/fit";
  import OutcomeHeatmap from "#lib/OutcomeHeatmap.svelte";
  import PamSimulator from "#lib/Pam.svelte";
  import ParameterScanSimulator from "#lib/ParameterScan.svelte";
  import Simulator from "#lib/TimeCourse.svelte";
  import {
    Accordion,
    Button,
    ButtonMenu,
    ButtonMenuItem,
    Div,
    DynBoxRow,
    Icon,
    Math,
    Pair,
    Popover,
    Row,
    Slider2 as Slider,
    type Box,
  } from "@computational-biology-aachen/design";
  import {
    defaultValue,
    KineticModelBuilder,
    OdeModelBuilder,
  } from "@computational-biology-aachen/mxlweb-core";
  import {
    modelToSbml,
    sbmlToModel,
  } from "@computational-biology-aachen/mxlweb-core/sbml";
  import type { Snippet } from "svelte";
  import { onDestroy, tick } from "svelte";
  import ModelEditor from "./ModelEditor.svelte";
  import OdeModelEditor from "./OdeModelEditor.svelte";
  import OutcomeHeatmapEditor from "./OutcomeHeatmapEditor.svelte";
  import PamScanEditor from "./PamScanEditor.svelte";
  import ParameterScanEditor from "./ParameterScanEditor.svelte";
  import Sensitivity from "./Sensitivity.svelte";
  import SensitivityEditor from "./SensitivityEditor.svelte";
  import AnalysisEditor from "./TimeCourseEditor.svelte";

  let {
    children,
    name,
    initModel,
    analyses = $bindable(),
    equationsOpen = true,
    fitComponent: FitComponent = Fit,
    fitPreset,
  }: {
    name: string;
    initModel: () => KineticModelBuilder | OdeModelBuilder;
    analyses: Analyses;
    children?: Snippet;
    equationsOpen?: boolean;
    /** Swaps out the "Fit" popover's component — defaults to the ordinary
     * upload-your-own-data `Fit` (mxlweb-core/fit). Lets a page like the UDE showcase
     * inject a variant pre-seeded with fixed data without every other
     * model page's Fit popover carrying that variant's extra state. */
    fitComponent?: typeof Fit;
    /** Data the "Fit" popover starts with already loaded — see the
     * `showcase/ode-*` pages. */
    fitPreset?: FitPreset;
  } = $props();

  // The model's own PAM analyses double as ready-made fit protocols, so a
  // measured trace of the same experiment can be fit without re-entering
  // its light protocol.
  let pamProtocolPresets = $derived(
    analyses.flatMap(({ entry, view }) =>
      entry.kind === "pam"
        ? [
            {
              label: `${view.title} (this model)`,
              groups: entry.pamProtocol,
              ppfdKey: entry.ppfdKey,
            },
          ]
        : [],
    ),
  );

  let model = $derived(initModel());

  // One analysis pool per page, created on the first run.
  const runner = createAnalysisRunner(createPagePool);
  onDestroy(() => runner.dispose());

  // Bumped whenever the live model changes (slider commit, edit, load,
  // reset, fit): every analysis re-runs. View settings never do.
  let modelVersion = $state(0);

  let analysisById = $derived.by(() => {
    // transient lookup rebuilt by this derived, not reactive state
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const map = new Map<number, Analysis>();
    for (const analysis of analyses) {
      map.set(analysis.entry.id, analysis);
    }
    return map;
  });

  let boxes = $derived(
    analyses.map(({ entry, view }) => ({ ...view, id: entry.id })),
  );

  function runAllSimulations() {
    modelVersion++;
  }

  function replaceAnalysis(updated: Analysis) {
    analyses = analyses.map((a) =>
      a.entry.id === updated.entry.id ? updated : a,
    );
  }

  let parSliders = $derived.by(() => {
    // NN block weights/biases must never surface as sliders (ADR 0005
    // §2.1.3) — the generator itself never sets `.slider`, so this only
    // matters defensively against a loaded .mxl.json with a hand-set one.
    const owned = model.nnBlockScaleParameterNames();
    return model.parameters
      .entries()
      .filter((k) => k[1].slider !== undefined && !owned.has(k[0]))
      .map(([id, par]) => {
        return {
          id: id,
          name: par.displayName,
          init: par.value,
          min: par.slider!.min,
          max: par.slider!.max,
          step: par.slider!.step,
        };
      })
      .toArray();
  });

  let varSliders = $derived.by(() => {
    return model.variables
      .entries()
      .filter(
        (k) => k[1].slider !== undefined && typeof k[1].value === "number",
      )
      .map(([id, par]) => {
        return {
          id: id,
          name: par.displayName,
          init: par.value as number,
          min: par.slider!.min,
          max: par.slider!.max,
          step: par.slider!.step,
        };
      })
      .toArray();
  });

  let fileInput = $state<HTMLInputElement | null>(null);
  let loadError = $state<string | null>(null);
  // SBML/MxlPy export both throw for a model with any NN block (neither
  // format can represent one) -- surfaced here rather than left as an
  // uncaught exception the export button's onclick would otherwise produce.
  let exportError = $state<string | null>(null);
  let pendingBox = $state<Box | null>(null);
  let pickerEl = $state<HTMLDialogElement | null | undefined>(null);
  // Model and Fit editors are modal: an outside click must not discard edits.
  let modelEditorEl = $state<HTMLDialogElement | null | undefined>(null);
  let fitEditorEl = $state<HTMLDialogElement | null | undefined>(null);
  let analysisEditorEls = $state<
    Record<number, HTMLDialogElement | null | undefined>
  >({});

  function downloadText(content: string, filename: string, type: string) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function saveModel() {
    // SBML is a reaction-network format; only kinetic models can be exported.
    if (!(model instanceof KineticModelBuilder)) return;
    exportError = null;
    try {
      downloadText(
        modelToSbml(model, name),
        `${name.replace(/[^A-Za-z0-9]/g, "_")}.sbml`,
        "application/xml",
      );
    } catch (e) {
      exportError = e instanceof Error ? e.message : "Failed to export SBML";
    }
  }

  function savePython() {
    downloadText(
      model.buildPython([]),
      `${name.replace(/[^A-Za-z0-9]/g, "_")}.py`,
      "text/x-python",
    );
  }

  function saveMxlpy() {
    exportError = null;
    try {
      downloadText(
        model.buildMxlpy(),
        `${name.replace(/[^A-Za-z0-9]/g, "_")}.py`,
        "text/x-python",
      );
    } catch (e) {
      exportError = e instanceof Error ? e.message : "Failed to export MxlPy";
    }
  }

  function saveMxlweb() {
    downloadText(
      model.buildMxlweb(),
      `${name.replace(/[^A-Za-z0-9]/g, "_")}.ts`,
      "text/typescript",
    );
  }

  function saveMxlJson() {
    downloadText(
      model.buildMxlJson(name),
      `${name.replace(/[^A-Za-z0-9]/g, "_")}.json`,
      "text/json",
    );
  }

  async function handleFileLoad(event: Event) {
    loadError = null;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const loaded = sbmlToModel(text);
      model = loaded;
      runAllSimulations();
    } catch (e) {
      loadError = e instanceof Error ? e.message : "Failed to load model";
    }
    input.value = "";
  }

  function handleAdd(box: Box) {
    pendingBox = box;
    pickerEl?.showPopover();
  }

  function addTimeCourse(box: Box) {
    analyses = [
      ...analyses,
      {
        entry: {
          kind: "simulation",
          id: box.id,
          method: "radau5",
          timeoutInSeconds: 20,
          tEnd: 10,
          nTimePoints: 100,
        },
        view: {
          title: "New",
          idx: analyses.length,
          span: box.span,
          lineDisplay: "current",
        },
      },
    ];
  }

  function addPam(box: Box) {
    analyses = [
      ...analyses,
      {
        entry: {
          kind: "pam",
          id: box.id,
          method: "radau5",
          timeoutInSeconds: 60,
          ppfdKey: "PPFD",
          fluoKey: "Fluo",
          nTimePoints: 100,
          pamProtocol: [
            {
              steps: [
                { pfd: 0, duration: 2 },
                { pfd: 5000, duration: 0.8 },
              ],
              repetitions: 1,
            },
            {
              steps: [
                { pfd: 0, duration: 27.2 },
                { pfd: 5000, duration: 0.8 },
              ],
              repetitions: 1,
            },
            {
              steps: [
                { pfd: 100, duration: 84.2 },
                { pfd: 5000, duration: 0.8 },
              ],
              repetitions: 3,
            },
            {
              steps: [{ pfd: 100, duration: 14.2 }],
              repetitions: 1,
            },
          ],
        },
        view: {
          title: "PAM",
          idx: analyses.length,
          span: box.span,
          lineDisplay: "current",
        },
      },
    ];
  }

  function addParameterScan(box: Box) {
    // Skip NN-block-owned weights/biases (ADR 0005 §2.1.3) — otherwise a
    // model with a trained block could default to a scan target that
    // ParameterScanEditor's own dropdown then excludes as an option.
    const owned = model.nnBlockScaleParameterNames();
    const firstParam = model.parameters.keys().find((k) => !owned.has(k)) ?? "";
    analyses = [
      ...analyses,
      {
        entry: {
          kind: "parameterScan",
          id: box.id,
          method: "radau5",
          timeoutInSeconds: 120,
          parameter: firstParam,
          min: 0,
          max: 10,
          steps: 20,
          mode: "finalValue",
          tEnd: 10_000,
          tolerance: 1e-4,
        },
        view: {
          title: "Parameter Scan",
          idx: analyses.length,
          span: 3,
          lineDisplay: "current",
        },
      },
    ];
  }

  /** At the end of the page's first time course, if it has one. */
  function addSensitivity(box: Box) {
    const timeCourse = analyses
      .map((a) => a.entry)
      .find((e) => e.kind === "simulation");
    analyses = [
      ...analyses,
      {
        entry: {
          kind: "sensitivity",
          id: box.id,
          method: "radau5",
          timeoutInSeconds: 60,
          output: model.getNames()[0] ?? "",
          time: timeCourse?.tEnd ?? 10,
        },
        view: {
          title: "Sensitivities",
          idx: analyses.length,
          span: box.span,
        },
      },
    ];
  }
</script>

<Div>
  <Row
    stack
    justify="between"
    gap="0.5rem"
  >
    <Pair>
      <a
        class="light"
        style="font-size: var(--text-sm);"
        href={resolve("/models")}
      >
        Models
      </a>
      <span
        class="light"
        style="font-size: var(--text-sm);"
      >
        /
      </span>
      <span
        class="bold"
        style="font-size: var(--text-sm);"
      >
        {name}
      </span>
    </Pair>
    <Pair justify="end">
      {#if model instanceof KineticModelBuilder}
        <Button
          variant="secondary"
          onclick={() => fileInput?.click()}
        >
          Load
        </Button>
      {/if}

      <ButtonMenu label="Save">
        {#if model instanceof KineticModelBuilder}
          <ButtonMenuItem onclick={saveModel}>SBML</ButtonMenuItem>
        {/if}
        <ButtonMenuItem onclick={saveMxlpy}>MxlPy</ButtonMenuItem>
        <ButtonMenuItem onclick={saveMxlJson}>mxl.json</ButtonMenuItem>
        <ButtonMenuItem onclick={saveMxlweb}>mxlweb</ButtonMenuItem>
        <ButtonMenuItem onclick={savePython}>Python</ButtonMenuItem>
      </ButtonMenu>
      <Button onclick={() => fitEditorEl?.showModal()}>Fit</Button>
      <Button
        onclick={() => {
          model = initModel();
          runAllSimulations();
        }}
      >
        Reset
      </Button>
      <Button onclick={() => modelEditorEl?.showModal()}>Edit model</Button>
    </Pair>
  </Row>
  <input
    type="file"
    accept=".sbml,.xml"
    bind:this={fileInput}
    onchange={handleFileLoad}
    style="display:none"
  />
  {#if loadError}
    <p class="load-error">{loadError}</p>
  {/if}
  {#if exportError}
    <p class="load-error">{exportError}</p>
  {/if}
  {#if children}
    {@render children()}
  {/if}

  <Accordion
    variant="plain"
    bind:open={equationsOpen}
  >
    {#snippet header()}
      <Icon>function</Icon>
      <h3>Model Equations</h3>
    {/snippet}
    <div class="centered">
      <Math
        tex={model.buildTex()}
        fontSize="0.9rem"
        display
      />
    </div>
    {#if model.events.size > 0}
      <h4>Events</h4>
      <div class="centered">
        <Math
          tex={model.buildTexEvents()}
          fontSize="0.9rem"
          display
        />
      </div>
    {/if}
  </Accordion>

  {#if parSliders.length > 0}
    <Pair>
      <Icon>tune</Icon>
      <h3>Simulation parameters</h3>
    </Pair>
    <div class="grid-row">
      {#each parSliders as par (par.id)}
        <Slider
          name={defaultValue(par.name, par.id)}
          callback={runAllSimulations}
          bind:val={
            () => {
              return model.parameters.get(par.id)!.value;
            },
            (val) => {
              let old = model.parameters.get(par.id)!;

              model.parameters = model.parameters.set(par.id, {
                ...old,
                value: val,
              });
            }
          }
          min={par.min}
          max={par.max}
          step={par.step}
        />
      {/each}
    </div>
  {/if}

  {#if varSliders.length > 0}
    <Pair>
      <Icon>tune</Icon>
      <h3>Initial conditions</h3>
    </Pair>
    <div class="grid-row">
      {#each varSliders as vari (vari.id)}
        <Slider
          name={defaultValue(vari.name, vari.id)}
          callback={runAllSimulations}
          bind:val={
            () => {
              return model.variables.get(vari.id)!.value as number;
            },
            (val) => {
              let old = model.variables.get(vari.id)!;
              model.variables = model.variables.set(vari.id, {
                ...old,
                value: val,
              });
            }
          }
          min={vari.min}
          max={vari.max}
          step={vari.step}
        />
      {/each}
    </div>
  {/if}

  <Pair>
    <Icon>analytics</Icon>
    <h3>Analyses</h3>
  </Pair>

  <DynBoxRow
    items={boxes}
    onAdd={handleAdd}
    onRemove={(box) => {
      analyses = analyses.filter((a) => a.entry.id !== box.id);
    }}
  >
    {#snippet children({ box })}
      {@const analysis = analysisById.get(box.id)}
      {#if analysis}
        {@const { entry, view } = analysis}
        {#if entry.kind === "simulation"}
          <Simulator
            model={model}
            modelVersion={modelVersion}
            entry={entry}
            view={view}
            runner={runner}
          />
        {:else if entry.kind === "parameterScan"}
          <ParameterScanSimulator
            model={model}
            modelVersion={modelVersion}
            entry={entry}
            view={view}
            runner={runner}
          />
        {:else if entry.kind === "pam"}
          <PamSimulator
            model={model}
            modelVersion={modelVersion}
            entry={entry}
            view={view}
            runner={runner}
          />
        {:else if entry.kind === "outcomeHeatmap"}
          <OutcomeHeatmap
            model={model}
            modelVersion={modelVersion}
            entry={entry}
            runner={runner}
          />
        {:else if entry.kind === "sensitivity"}
          <Sensitivity
            model={model}
            modelVersion={modelVersion}
            entry={entry}
            runner={runner}
          />
        {/if}
      {/if}
    {/snippet}
  </DynBoxRow>
</Div>

<Popover
  size="xs"
  popovertarget="add-analysis-picker"
  label="Add analysis"
  bind:el={pickerEl}
>
  <p class="picker-title">Add analysis</p>
  <button
    class="picker-option"
    onclick={async () => {
      if (!pendingBox) return;
      addTimeCourse(pendingBox);
      const id = pendingBox.id;
      pendingBox = null;
      pickerEl?.hidePopover();
      await tick();
      analysisEditorEls[id]?.showPopover();
    }}
  >
    <Icon>show_chart</Icon>
    Time Course
  </button>
  <button
    class="picker-option"
    onclick={async () => {
      if (!pendingBox) return;
      addParameterScan(pendingBox);
      const id = pendingBox.id;
      pendingBox = null;
      pickerEl?.hidePopover();
      await tick();
      analysisEditorEls[id]?.showPopover();
    }}
  >
    <Icon>stacked_line_chart</Icon>
    Parameter Scan
  </button>
  <button
    class="picker-option"
    onclick={async () => {
      if (!pendingBox) return;
      addPam(pendingBox);
      const id = pendingBox.id;
      pendingBox = null;
      pickerEl?.hidePopover();
      await tick();
      analysisEditorEls[id]?.showPopover();
    }}
  >
    <Icon>pulse_alert</Icon>
    PAM Fluorescence
  </button>
  <button
    class="picker-option"
    onclick={async () => {
      if (!pendingBox) return;
      addSensitivity(pendingBox);
      const id = pendingBox.id;
      pendingBox = null;
      pickerEl?.hidePopover();
      await tick();
      analysisEditorEls[id]?.showPopover();
    }}
  >
    <Icon>bar_chart</Icon>
    Sensitivities
  </button>
</Popover>
<Popover
  modal
  size="lg"
  popovertarget="model-editor"
  label="Model editor"
  bind:el={modelEditorEl}
>
  {#if model instanceof OdeModelBuilder}
    <OdeModelEditor
      parent={model}
      popovertarget="model-editor"
      onSave={(edited) => {
        model = edited;
        runAllSimulations();
      }}
    />
  {:else}
    <ModelEditor
      parent={model}
      popovertarget="model-editor"
      onSave={(edited) => {
        model = edited;
        runAllSimulations();
      }}
    />
  {/if}
</Popover>

<Popover
  modal
  size="lg"
  popovertarget="fit-editor"
  label="Fit to data"
  bind:el={fitEditorEl}
>
  <FitComponent
    model={model}
    backend={backends.wasmRadau5}
    createPool={createWasmPool}
    popovertarget="fit-editor"
    onApply={runAllSimulations}
    protocolPresets={pamProtocolPresets}
    preset={fitPreset}
  />
</Popover>

{#each analyses as analysis (analysis.entry.id)}
  {@const id = analysis.entry.id}
  {@const entry = analysis.entry}
  <Popover
    size="sm"
    popovertarget={`analysis-editor-${id}`}
    label="Analysis settings"
    bind:el={analysisEditorEls[id]}
  >
    {#if entry.kind === "simulation"}
      <AnalysisEditor
        parent={{ entry, view: analysis.view }}
        model={model}
        onSave={replaceAnalysis}
        popovertarget={`analysis-editor-${id}`}
      />
    {:else if entry.kind === "parameterScan"}
      <ParameterScanEditor
        parent={{ entry, view: analysis.view }}
        model={model}
        onSave={replaceAnalysis}
        popovertarget={`analysis-editor-${id}`}
      />
    {:else if entry.kind === "pam"}
      <PamScanEditor
        parent={{ entry, view: analysis.view }}
        model={model}
        onSave={replaceAnalysis}
        popovertarget={`analysis-editor-${id}`}
      />
    {:else if entry.kind === "outcomeHeatmap"}
      <OutcomeHeatmapEditor
        parent={{ entry, view: analysis.view }}
        model={model}
        onSave={replaceAnalysis}
        popovertarget={`analysis-editor-${id}`}
      />
    {:else if entry.kind === "sensitivity"}
      <SensitivityEditor
        parent={{ entry, view: analysis.view }}
        model={model}
        onSave={replaceAnalysis}
        popovertarget={`analysis-editor-${id}`}
      />
    {/if}
  </Popover>
{/each}

<style>
  .load-error {
    margin: 0;
    color: var(--color-danger);
    font-size: 0.875rem;
  }

  .centered {
    display: flex;
    justify-content: center;
    width: 100%;
  }
  .grid-row {
    display: flex;
    flex-direction: column;
    align-items: inherit;
    box-shadow: var(--shadow-sm);
    border-radius: var(--radius-lg);
    background-color: var(--color-surface);
    padding: 1.5rem;
    width: 100%;

    @media (min-width: 768px) {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr 1fr;
      align-items: center;
    }
  }
  .bold {
    font-weight: 600;
  }
  .light {
    color: var(--slate-400);
    font-weight: 400;
  }
  a.light:hover {
    color: var(--color-primary);
  }
  .picker-title {
    margin: 0;
    font-weight: 600;
    font-size: 1rem;
  }
  .picker-option {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    transition: background 0.15s ease;
    cursor: pointer;
    border: var(--border);
    border-radius: var(--radius-lg);
    background: transparent;
    padding: 0.75rem 1rem;
    width: 100%;
    font-size: 0.9rem;
    text-align: left;
  }
  .picker-option:hover {
    border-color: var(--color-primary);
    background: color-mix(in srgb, var(--color-primary) 10%, transparent);
    color: var(--color-primary);
  }
</style>
