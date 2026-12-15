<script lang="ts">
  import { METHODS, type Analysis, type ParameterScanEntry } from "#lib";
  import {
    Button,
    InputCheckbox,
    InputChoice,
    InputNumber,
    InputNumberOptional,
    InputText,
    Row,
  } from "@computational-biology-aachen/design";
  import type { ModelBuilderBase } from "@computational-biology-aachen/mxlweb-core";
  import { untrack } from "svelte";
  import TableSearch from "./TableSearch.svelte";
  import { fuzzyMatch } from "./utils";

  let {
    parent,
    model,
    onSave,
    popovertarget,
  }: {
    parent: Analysis<ParameterScanEntry>;
    model: ModelBuilderBase;
    onSave: (analysis: Analysis<ParameterScanEntry>) => void;
    popovertarget: string;
  } = $props();

  // Every editor is mounted at once (inside Popovers), so ids must be unique.
  const uid = $props.id();

  let title = $derived(parent.view.title);
  let parameter = $derived(parent.entry.parameter);
  let tEnd = $derived(parent.entry.tEnd);
  let min = $derived(parent.entry.min);
  let max = $derived(parent.entry.max);
  let steps = $derived(parent.entry.steps);
  let timeoutInSeconds = $derived(parent.entry.timeoutInSeconds);
  let tolerance = $derived(parent.entry.tolerance);
  let steadyStateTol: number = $derived(parent.entry.steadyStateTol ?? 1e-6);
  let steadyStateTolAuto: boolean = $derived(
    untrack(() => parent.entry.steadyStateTol) === undefined,
  );
  let mode = $derived(parent.entry.mode);
  let varQuery = $state("");

  let xMin: number = $derived(parent.view.xMin || 0);
  let xMax: number = $derived(parent.view.xMax || 10);
  let yMin: number = $derived(parent.view.yMin || 0);
  let yMax: number = $derived(parent.view.yMax || 10);
  let xMinAuto: boolean = $derived(
    untrack(() => parent.view.xMin) ? false : true,
  );
  let xMaxAuto: boolean = $derived(
    untrack(() => parent.view.xMax) ? false : true,
  );
  let yMinAuto: boolean = $derived(
    untrack(() => parent.view.yMin) ? false : true,
  );
  let yMaxAuto: boolean = $derived(
    untrack(() => parent.view.yMax) ? false : true,
  );
  let method = $state(untrack(() => parent.entry.method));
  let showDerived = $state(untrack(() => parent.view.showDerived ?? false));
  let lineDisplay = $state(untrack(() => parent.view.lineDisplay ?? "current"));

  let allAvailableKeys = $derived([
    ...model.variables.keys(),
    ...(showDerived ? model.derivedNames() : []),
  ]);

  let filteredKeys = $derived(
    allAvailableKeys.filter((key) => fuzzyMatch(keyLabel(key), varQuery)),
  );

  let selectedKeys = $state<string[] | undefined>(
    untrack(() => parent.view.selectedKeys),
  );

  let normalizedKeys = $state<string[]>(
    untrack(() => parent.view.normalizedKeys ?? []),
  );

  function keyLabel(key: string): string {
    return model.getDisplayNames().get(key) ?? key;
  }

  function isSelected(key: string): boolean {
    return selectedKeys === undefined || selectedKeys.includes(key);
  }

  function toggle(key: string, checked: boolean) {
    if (checked) {
      if (selectedKeys === undefined) return;
      const next = [...selectedKeys, key];
      selectedKeys = next.length >= allAvailableKeys.length ? undefined : next;
    } else {
      const current = selectedKeys ?? [...allAvailableKeys];
      selectedKeys = current.filter((k) => k !== key);
    }
  }

  function isNormalized(key: string): boolean {
    return normalizedKeys.includes(key);
  }

  function toggleNormalized(key: string, checked: boolean) {
    if (checked) {
      normalizedKeys = [...normalizedKeys, key];
    } else {
      normalizedKeys = normalizedKeys.filter((k) => k !== key);
    }
  }

  // NN block weights/biases are never a valid scan target (ADR 0005 §2.1.3)
  // — a block is trained as one unit, not swept parameter-by-parameter.
  let ownedParams = $derived(model.nnBlockScaleParameterNames());
  let parameterKeys = $derived(
    [...model.parameters.keys()].filter((key) => !ownedParams.has(key)),
  );
</script>

<Row
  stack
  justify="between"
  gap="0.5rem"
>
  <h2>Edit parameter scan</h2>
  <Button
    onclick={() =>
      onSave({
        entry: {
          ...parent.entry,
          parameter,
          min,
          max,
          steps,
          mode,
          tolerance,
          steadyStateTol: steadyStateTolAuto ? undefined : steadyStateTol,
          tEnd,
          timeoutInSeconds,
          method,
        },
        view: {
          ...parent.view,
          title,
          xMin: xMinAuto ? undefined : xMin,
          xMax: xMaxAuto ? undefined : xMax,
          yMin: yMinAuto ? undefined : yMin,
          yMax: yMaxAuto ? undefined : yMax,
          showDerived,
          selectedKeys,
          normalizedKeys:
            normalizedKeys.length > 0 ? normalizedKeys : undefined,
          lineDisplay,
        },
      })}
    popovertarget={popovertarget}
    popovertargetaction="hide"
  >
    Save
  </Button>
</Row>

<InputText
  id="scan-name"
  label="Name: "
  bind:value={title}
/>

<div class="field-row">
  <label for="scan-parameter">Parameter: </label>
  <select
    id="scan-parameter"
    bind:value={parameter}
  >
    {#each parameterKeys as key (key)}
      <option value={key}>
        {model.parameters.get(key)?.displayName ?? key}
      </option>
    {/each}
  </select>
</div>

<InputNumber
  id="scan-min"
  label="Min: "
  bind:value={min}
/>
<InputNumber
  id="scan-max"
  label="Max: "
  bind:value={max}
/>
<InputNumber
  id="scan-steps"
  label="Steps: "
  bind:value={steps}
/>
<InputChoice
  id="{uid}-mode"
  label="Mode"
  bind:value={mode}
>
  <option value="finalValue">Final value at end time</option>
  <option value="steadyState">Steady-state search</option>
</InputChoice>
{#if mode === "finalValue"}
  <InputNumber
    id="final-time"
    label="Simulate until: "
    bind:value={tEnd}
  />
{/if}
<InputNumber
  id="scan-timeout"
  label="Simulation timeout in seconds: "
  bind:value={timeoutInSeconds}
/>
{#if mode === "finalValue"}
  <InputNumber
    id="scan-tolerance"
    label="Steady-state tolerance (L2): "
    bind:value={tolerance}
  />
{:else}
  <InputNumberOptional
    id="{uid}-steady-state-tol"
    valueLabel="Search tolerance: "
    condLabel="Default?"
    bind:value={steadyStateTol}
    bind:condition={steadyStateTolAuto}
  />
{/if}

<InputChoice
  id="{uid}-method"
  label="Method"
  bind:value={method}
>
  {#each METHODS as m (m.id)}
    <option value={m.id}>{m.label}</option>
  {/each}
</InputChoice>

<InputChoice
  id="line-display"
  label="LineDisplay"
  bind:value={lineDisplay}
>
  <option value="current">Only current</option>
  <option value="last">Compare to last</option>
  <option value="first">Compare to first</option>
</InputChoice>

<h3>Plot options</h3>
<InputNumberOptional
  id="yMin"
  valueLabel="yMin: "
  condLabel="Auto?"
  bind:value={yMin}
  bind:condition={yMinAuto}
/>
<InputNumberOptional
  id="yMax"
  valueLabel="yMax: "
  condLabel="Auto?"
  bind:value={yMax}
  bind:condition={yMaxAuto}
/>
<InputNumberOptional
  id="xMax"
  valueLabel="xMax: "
  condLabel="Auto?"
  bind:value={xMin}
  bind:condition={xMinAuto}
/>
<InputNumberOptional
  id="xMax"
  valueLabel="xMax: "
  condLabel="Auto?"
  bind:value={xMax}
  bind:condition={xMaxAuto}
/>
<InputCheckbox
  id="showDerived"
  label="Show assignments & reactions"
  bind:checked={showDerived}
/>

<details>
  <summary class="section-summary">Variable selection</summary>
  <TableSearch bind:value={varQuery} />
  <div class="key-grid-header">
    <span></span>
    <span>Show</span>
    <span>Normalize</span>
  </div>
  {#each filteredKeys as key (key)}
    <div class="key-row">
      <label for="{uid}-sel-{key}">{keyLabel(key)}</label>
      <input
        id="{uid}-sel-{key}"
        type="checkbox"
        checked={isSelected(key)}
        onchange={(e) => toggle(key, e.currentTarget.checked)}
      />
      <input
        id="{uid}-norm-{key}"
        aria-label="Normalize {keyLabel(key)}"
        type="checkbox"
        checked={isNormalized(key)}
        onchange={(e) => toggleNormalized(key, e.currentTarget.checked)}
      />
    </div>
  {/each}
</details>

<style>
  .field-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
    gap: 0.5rem;
  }

  select {
    border: var(--border);
    border-radius: var(--radius-lg);
    background-color: transparent;
    padding: 0.35rem 0.5rem;
    width: 100%;
    font-size: 0.875rem;
  }

  select:hover {
    border: var(--border-primary);
  }

  details {
    margin-top: 0.5rem;
  }

  .section-summary {
    cursor: pointer;
    padding: 0.25rem 0;
    font-weight: var(--weight-bold);
    font-size: 0.875rem;
    list-style: none;
    user-select: none;
  }

  .section-summary::before {
    vertical-align: middle;
    content: "▶ ";
    font-size: 0.6rem;
  }

  details[open] .section-summary::before {
    content: "▼ ";
  }

  .key-grid-header,
  .key-row {
    display: grid;
    grid-template-columns: 1fr auto auto;
    align-items: center;
    gap: 0.5rem;
    padding: 0.1rem 0;
  }

  .key-grid-header span:not(:first-child) {
    width: 2.5rem;
    color: var(--color-text-muted, #888);
    font-weight: var(--weight-bold);
    font-size: 0.75rem;
    text-align: center;
  }

  .key-row input[type="checkbox"] {
    justify-self: center;
    cursor: pointer;
    width: 1rem;
    height: 1rem;
  }

  .key-row label {
    cursor: pointer;
    font-size: 0.875rem;
  }
</style>
