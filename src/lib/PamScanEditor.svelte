<script lang="ts">
  import { METHODS, type Analysis, type PamEntry } from "#lib";
  import {
    Button,
    Icon,
    InputCheckbox,
    InputChoice,
    InputNumber,
    InputText,
    Row,
  } from "@computational-biology-aachen/design";
  import type { ModelBuilderBase } from "@computational-biology-aachen/mxlweb-core";
  import { untrack } from "svelte";
  import {
    migratePamPhases,
    PREDEFINED_PROTOCOLS,
    type PamGroup,
  } from "./protocol";
  import TableSearch from "./TableSearch.svelte";
  import { fuzzyMatch } from "./utils";

  let {
    parent,
    model,
    onSave,
    popovertarget,
  }: {
    parent: Analysis<PamEntry>;
    model: ModelBuilderBase;
    onSave: (analysis: Analysis<PamEntry>) => void;
    popovertarget: string;
  } = $props();

  // Every editor is mounted at once (inside Popovers), so ids must be unique.
  const uid = $props.id();

  function initGroups(): PamGroup[] {
    const raw = untrack(() => $state.snapshot(parent.entry.pamProtocol));
    if (raw.length > 0 && "backgroundPFD" in (raw[0] as object)) {
      return migratePamPhases(
        raw as unknown as Parameters<typeof migratePamPhases>[0],
      );
    }
    return raw as PamGroup[];
  }

  let title = $state(untrack(() => parent.view.title));
  let timeoutInSeconds = $state(untrack(() => parent.entry.timeoutInSeconds));
  let method = $state(untrack(() => parent.entry.method));
  let ppfdKey = $state(untrack(() => parent.entry.ppfdKey));
  let fluoKey = $state(untrack(() => parent.entry.fluoKey ?? ""));
  let groups = $state<PamGroup[]>(initGroups());
  let showDerived = $state(untrack(() => parent.view.showDerived ?? false));
  let nTimePoints = $state(untrack(() => parent.entry.nTimePoints));
  let lineDisplay = $state(untrack(() => parent.view.lineDisplay ?? "current"));
  let selectedPreset = $state("");
  let varQuery = $state("");

  let allAvailableKeys = $derived([
    ...model.variables.keys(),
    ...(showDerived ? model.derivedNames() : []),
    "NPQ",
  ]);

  let selectedKeys = $state<string[] | undefined>(
    untrack(() => parent.view.selectedKeys),
  );

  let normalizedKeys = $state<string[]>(
    untrack(() => parent.view.normalizedKeys ?? []),
  );

  function keyLabel(key: string): string {
    return model.getDisplayNames().get(key) ?? key;
  }

  let filteredKeys = $derived(
    allAvailableKeys.filter((key) => fuzzyMatch(keyLabel(key), varQuery)),
  );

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

  function addGroup() {
    groups = [
      ...groups,
      {
        steps: [{ pfd: 100, duration: 60 }],
        repetitions: 1,
      },
    ];
  }

  function removeGroup(i: number) {
    groups = groups.filter((_, idx) => idx !== i);
  }

  function addStep(groupIdx: number) {
    groups = groups.map((g, i) =>
      i === groupIdx
        ? { ...g, steps: [...g.steps, { pfd: 100, duration: 60 }] }
        : g,
    );
  }

  function removeStep(groupIdx: number, stepIdx: number) {
    groups = groups.map((g, i) =>
      i === groupIdx
        ? { ...g, steps: g.steps.filter((_, si) => si !== stepIdx) }
        : g,
    );
  }
</script>

<Row
  stack
  justify="between"
  gap="0.5rem"
>
  <h2>Edit PAM analysis</h2>
  <Button
    onclick={() =>
      onSave({
        entry: {
          ...parent.entry,
          timeoutInSeconds,
          method,
          ppfdKey,
          fluoKey: fluoKey || undefined,
          pamProtocol: $state.snapshot(groups),
          nTimePoints,
        },
        view: {
          ...parent.view,
          title,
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
  id="pam-name"
  label="Name: "
  bind:value={title}
/>
<InputText
  id="pam-ppfd-key"
  label="Illumination parameter key: "
  bind:value={ppfdKey}
/>
<InputText
  id="pam-fluo-key"
  label="Fluorescence key (empty to skip NPQ): "
  bind:value={fluoKey}
/>
<InputNumber
  id="pam-timeout"
  label="Simulation timeout in seconds: "
  bind:value={timeoutInSeconds}
/>
<InputNumber
  id="pam-nTimePoints"
  label="Time points per step: "
  bind:value={nTimePoints}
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
  <option value="last">Compare to previous</option>
  <option value="first">Compare to first</option>
</InputChoice>

<h3>Protocol phases</h3>

<div class="preset-row">
  <label
    class="preset-label"
    for="pam-preset"
  >
    Load preset:
  </label>
  <select
    id="pam-preset"
    class="preset-select"
    bind:value={selectedPreset}
    onchange={() => {
      const preset = PREDEFINED_PROTOCOLS.find(
        (p) => p.name === selectedPreset,
      );
      if (preset) {
        groups = structuredClone(preset.groups);
      }
    }}
  >
    <option value="">select</option>
    {#each PREDEFINED_PROTOCOLS as preset (preset.name)}
      <option value={preset.name}>{preset.name}</option>
    {/each}
  </select>
</div>

{#each groups as group, gi (gi)}
  <div class="group">
    <div class="group-header">
      <span class="group-label">Group {gi + 1} - repeat</span>
      <InputNumber
        id="reps-{gi}"
        bind:value={group.repetitions}
      />
      <span class="group-label">times</span>
      <button
        class="remove"
        onclick={() => removeGroup(gi)}
        aria-label="Remove group"
      >
        <Icon
          fontSize="sm"
          color="inherit"
        >
          close
        </Icon>
      </button>
    </div>

    <div class="step-grid">
      <span class="header">PFD</span>
      <span class="header">Duration (s)</span>
      <span class="header">Label</span>
      <span></span>

      {#each group.steps as step, si (si)}
        <InputNumber
          id="step-pfd-{gi}-{si}"
          bind:value={step.pfd}
        />
        <InputNumber
          id="step-dur-{gi}-{si}"
          bind:value={step.duration}
        />
        <input
          id="step-label-{gi}-{si}"
          class="label-input"
          type="text"
          placeholder="label"
          value={step.label ?? ""}
          oninput={(e) => {
            step.label = e.currentTarget.value || undefined;
          }}
        />
        <button
          class="remove"
          onclick={() => removeStep(gi, si)}
          aria-label="Remove step"
        >
          <Icon
            fontSize="sm"
            color="inherit"
          >
            close
          </Icon>
        </button>
      {/each}
    </div>

    <button
      class="add"
      onclick={() => addStep(gi)}
    >
      <Icon
        fontSize="sm"
        color="inherit"
      >
        add
      </Icon>
      Add step
    </button>
  </div>
{/each}

<button
  class="add"
  onclick={addGroup}
>
  <Icon
    fontSize="sm"
    color="inherit"
  >
    add
  </Icon>
  Add group
</button>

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
  .group {
    margin-bottom: 1rem;
    border: var(--border);
    border-radius: var(--radius-lg);
    padding: 0.5rem 0.75rem;
  }

  .group-header {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    margin-bottom: 0.5rem;
  }

  .group-label {
    font-weight: var(--weight-bold);
    font-size: 0.875rem;
    white-space: nowrap;
  }

  .step-grid {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr auto;
    align-items: center;
    gap: 0.25rem 0.5rem;
    margin-bottom: 0.5rem;
    width: 100%;
  }

  .header {
    padding-bottom: 0.25rem;
    color: var(--text-secondary, #666);
    font-weight: var(--weight-bold);
    font-size: 0.75rem;
  }

  .remove {
    display: flex;
    align-items: center;
    cursor: pointer;
    border: none;
    border-radius: var(--radius-lg);
    background: none;
    padding: 0.25rem;
    color: var(--text-secondary, #888);
  }

  .remove:hover {
    background-color: color-mix(in srgb, var(--error, #c00) 10%, transparent);
    color: var(--error, #c00);
  }

  .add {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    cursor: pointer;
    border: var(--border);
    border-radius: var(--radius-lg);
    background: none;
    padding: 0.35rem 0.75rem;
    font-size: 0.875rem;
  }

  .add:hover {
    background-color: var(--bg-hover, #f5f5f5);
  }

  .label-input {
    border: var(--border);
    border-radius: var(--radius-lg);
    background-color: transparent;
    padding: 0.35rem 0.5rem;
    width: 100%;
    font-size: 0.875rem;
  }

  .preset-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
  }

  .preset-label {
    font-size: 0.875rem;
    white-space: nowrap;
  }

  .preset-select {
    flex: 1;
    cursor: pointer;
    border: var(--border);
    border-radius: var(--radius-lg);
    background-color: transparent;
    padding: 0.35rem 0.5rem;
    font-size: 0.875rem;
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
