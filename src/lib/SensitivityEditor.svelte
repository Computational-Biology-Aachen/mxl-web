<script lang="ts">
  import { ADJOINT_METHODS, type Analysis, type SensitivityEntry } from "#lib";
  import {
    Button,
    InputChoice,
    InputNumber,
    InputText,
    Row,
  } from "@computational-biology-aachen/design";
  import type { ModelBuilderBase } from "@computational-biology-aachen/mxlweb-core";

  let {
    parent,
    model,
    onSave,
    popovertarget,
  }: {
    parent: Analysis<SensitivityEntry>;
    model: ModelBuilderBase;
    onSave: (analysis: Analysis<SensitivityEntry>) => void;
    popovertarget: string;
  } = $props();

  // Every editor is mounted at once (inside Popovers), so ids must be unique.
  const uid = $props.id();

  let title = $derived(parent.view.title);
  let output = $derived(parent.entry.output);
  let time = $derived(parent.entry.time);
  let timeoutInSeconds = $derived(parent.entry.timeoutInSeconds);
  let method = $derived(parent.entry.method);

  let displayNames = $derived(model.getDisplayNames());
  let outputGroups = $derived([
    { label: "Variables", names: model.getNames() },
    { label: "Assignments & reactions", names: model.derivedNames() },
  ]);
</script>

<Row
  stack
  justify="between"
  gap="0.5rem"
>
  <h2>Edit sensitivities</h2>
  <Button
    onclick={() =>
      onSave({
        entry: { ...parent.entry, output, time, timeoutInSeconds, method },
        view: { ...parent.view, title },
      })}
    popovertarget={popovertarget}
    popovertargetaction="hide"
  >
    Save
  </Button>
</Row>

<InputText
  id="{uid}-name"
  label="Name: "
  bind:value={title}
/>
<InputChoice
  id="{uid}-output"
  label="Output"
  bind:value={output}
>
  {#each outputGroups as group (group.label)}
    {#if group.names.length > 0}
      <optgroup label={group.label}>
        {#each group.names as name (name)}
          <option value={name}>{displayNames.get(name) ?? name}</option>
        {/each}
      </optgroup>
    {/if}
  {/each}
</InputChoice>
<InputNumber
  id="{uid}-time"
  label="At time: "
  bind:value={time}
/>
<InputNumber
  id="{uid}-timeout"
  label="Simulation timeout in seconds: "
  bind:value={timeoutInSeconds}
/>
<InputChoice
  id="{uid}-method"
  label="Method"
  bind:value={method}
>
  {#each ADJOINT_METHODS as m (m.id)}
    <option value={m.id}>{m.label}</option>
  {/each}
</InputChoice>
