<script lang="ts">
  import { METHODS, type Analysis, type SimulationEntry } from "#lib";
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
    parent: Analysis<SimulationEntry>;
    model: ModelBuilderBase;
    onSave: (analysis: Analysis<SimulationEntry>) => void;
    popovertarget: string;
  } = $props();

  // Every editor is mounted at once (inside Popovers), so ids must be unique.
  const uid = $props.id();

  let tEnd = $derived(parent.entry.tEnd);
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
  let title = $derived(parent.view.title);
  let timeoutInSeconds = $derived(parent.entry.timeoutInSeconds);
  let method = $state(untrack(() => parent.entry.method));
  let showDerived = $state(untrack(() => parent.view.showDerived ?? false));
  let nTimePoints = $state(untrack(() => parent.entry.nTimePoints));
  let lineDisplay = $state(untrack(() => parent.view.lineDisplay ?? "current"));
  let varQuery = $state("");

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
</script>

<Row
  stack
  justify="between"
  gap="0.5rem"
>
  <h2>Edit analysis</h2>
  <Button
    onclick={() =>
      onSave({
        entry: { ...parent.entry, tEnd, timeoutInSeconds, method, nTimePoints },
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
  id="name"
  label="Name: "
  bind:value={title}
/>
<InputNumber
  id="final-time"
  label="Simulate until: "
  bind:value={tEnd}
/>
<InputNumber
  id="timeoutInSeconds"
  label="Simulation timeout in seconds: "
  bind:value={timeoutInSeconds}
/>
<InputNumber
  id="nTimePoints"
  label="Time points: "
  bind:value={nTimePoints}
/>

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
