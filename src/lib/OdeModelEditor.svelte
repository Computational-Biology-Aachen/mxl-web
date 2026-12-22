<script lang="ts">
  import { closeContainer } from "#lib/closeContainer.js";
  import TableAssignments from "#lib/TableAssignment.svelte";
  import TableDifferentials from "#lib/TableDifferentials.svelte";
  import TableEvents from "#lib/TableEvents.svelte";
  import TableNNBlocks from "#lib/TableNNBlocks.svelte";
  import TableParameters from "#lib/TableParameters.svelte";
  import TableReadouts from "#lib/TableReadout.svelte";
  import {
    Button,
    Icon,
    Row,
    Tabs,
  } from "@computational-biology-aachen/design";
  import {
    defaultTexName,
    defaultValue,
    OdeModelBuilder,
  } from "@computational-biology-aachen/mxlweb-core";
  import { Num } from "@computational-biology-aachen/mxlweb-core/mathml";
  import EditorTutorial from "./EditorTutorial.svelte";
  import { OdeModelView, type RxnView } from "./modelView";
  import { buildEditorTutorial } from "./tutorial";

  let {
    parent,
    onSave,
    popovertarget,
  }: {
    parent: OdeModelBuilder;
    onSave: (fn: OdeModelBuilder) => void;
    popovertarget: string;
  } = $props();

  // ODE models have no reactions; the reused tables still expect the prop.
  let reactions: RxnView = $state([]);

  // This array feeds OdeModelView.toBuilder() on Save, which must
  // round-trip every entry's *current* value (including a fitted NN-block
  // weight) untouched — see ModelEditor.svelte's identical comment for why
  // the block-owned-row exclusion happens downstream in TableParameters
  // instead of here.
  let parameters = $derived(
    parent.parameters
      .entries()
      .map(([name, par]) => {
        return {
          ...par,
          id: name,
          texName: defaultValue(
            par.texName,
            defaultTexName(par.displayName || name),
          ),
        };
      })
      .toArray(),
  );
  let variables = $derived(
    parent.variables
      .entries()
      .map(([name, vari]) => {
        return {
          ...vari,
          id: name,
          texName: vari.texName || defaultTexName(vari.displayName || name),
          differential: parent.differentials.get(name) ?? new Num(0),
        };
      })
      .toArray(),
  );
  let assignments = $derived(
    parent.assignments
      .entries()
      .map(([name, assign]) => {
        return {
          ...assign,
          id: name,
          texName: assign.texName || defaultTexName(assign.displayName || name),
        };
      })
      .toArray(),
  );

  let nnBlocks = $derived(
    parent.nnBlocks
      .entries()
      .map(([name, block]) => {
        return { ...block, id: name };
      })
      .toArray(),
  );
  // See ModelEditor.svelte's identical derivation: weights/biases live in
  // `parent.nnWeights`, separate from `parent.parameters`, and must be
  // carried through so every reactive rebuild preserves a block's actual
  // values instead of silently Glorot-reinitializing them.
  let nnWeights = $derived(new Map(parent.nnWeights.entries()));
  let readouts = $derived(
    parent.readouts
      .entries()
      .map(([name, ro]) => {
        return {
          ...ro,
          id: name,
          texName: ro.texName || defaultTexName(ro.displayName || name),
        };
      })
      .toArray(),
  );

  let events = $derived(
    parent.events
      .entries()
      .map(([id, event]) => ({ ...event, id }))
      .toArray(),
  );

  let modelView = $derived(
    new OdeModelView(
      parameters,
      variables,
      assignments,
      nnBlocks,
      nnWeights,
      readouts,
      events,
    ),
  );
  let builder = $derived(modelView.toBuilder());
  let latex = $derived(
    [builder.buildTex(), builder.buildTexEvents()].filter(Boolean).join("\n"),
  );

  let tabs = [
    {
      name: "Variables",
      icon: "variable_add",
    },
    {
      name: "Parameters",
      icon: "tune",
    },
    {
      name: "Assignments",
      icon: "expand",
    },
    {
      name: "NN Blocks",
      icon: "model_training",
    },
    {
      name: "Readouts",
      icon: "visibility",
    },
  ];

  const eventsTab = { name: "Events", icon: "bolt" };
  let allTabs = $derived(events.length > 0 ? [...tabs, eventsTab] : tabs);

  let activeTab = $state(tabs[0].name);
  let cur = $derived(tabs.find((t) => t.name === activeTab) ?? tabs[0]);

  let tour = $state<EditorTutorial>();
  const tutorial = buildEditorTutorial({
    hasVariables: true,
    hasReactions: false,
    selectTab: (name) => {
      const tab = tabs.find((t) => t.name === name);
      if (tab) activeTab = tab.name;
    },
    getAssignments: () => assignments,
    setAssignments: (next) => (assignments = next as typeof assignments),
  });
</script>

<Row
  stack
  justify="between"
  gap="0.5rem"
>
  <hgroup>
    <h2>Model Details</h2>
    <p>
      Review and edit the model structure, variables and their differential
      equations, parameters, and assignments.
    </p>
  </hgroup>

  <div class="actions">
    <Button
      variant="secondary"
      onclick={() => tour?.start()}
    >
      Tutorial
    </Button>
    <Button
      variant="secondary"
      onclick={() => closeContainer(popovertarget)}
    >
      Close
    </Button>
    <span data-tour="save">
      <Button
        onclick={() => {
          onSave(modelView.toBuilder());
          closeContainer(popovertarget);
        }}
      >
        Save
      </Button>
    </span>
  </div>
</Row>

<Tabs
  tabs={allTabs.map((t) => ({ key: t.name, label: t.name, icon: t.icon }))}
  label="Model components"
  bind:activeKey={activeTab}
  data-tour="tabs"
>
  {#snippet children(_key: string)}
    <div
      class="card"
      data-tour="table"
    >
      {#if activeTab === eventsTab.name}
        <TableEvents events={builder.eventTex()} />
      {:else if cur.name === "Variables"}
        <TableDifferentials
          bind:variables={variables}
          parameters={parameters}
          assignments={assignments}
          reactions={reactions}
          nnBlocks={nnBlocks}
        />
      {:else if cur.name === "Parameters"}
        <TableParameters
          variables={variables}
          bind:parameters={parameters}
          assignments={assignments}
          reactions={reactions}
          nnBlocks={nnBlocks}
        />
      {:else if cur.name === "Assignments"}
        <TableAssignments
          variables={variables}
          parameters={parameters}
          bind:assignments={assignments}
          reactions={reactions}
          nnBlocks={nnBlocks}
        />
      {:else if cur.name === "NN Blocks"}
        <TableNNBlocks
          variables={variables}
          parameters={parameters}
          assignments={assignments}
          reactions={reactions}
          bind:nnBlocks={nnBlocks}
        />
      {:else}
        <TableReadouts
          variables={variables}
          parameters={parameters}
          assignments={assignments}
          reactions={reactions}
          nnBlocks={nnBlocks}
          bind:readouts={readouts}
        />
      {/if}
    </div>
  {/snippet}
</Tabs>

<div class="heading">
  <Icon>preview</Icon>
  <h3>Generated LaTeX Code</h3>
</div>

<div class="card padding">
  <!-- Focusable so keyboard users can scroll long lines. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <pre
    tabindex="0"
    aria-label="Generated LaTeX code">{latex}</pre>
</div>

<EditorTutorial
  bind:this={tour}
  steps={tutorial.steps}
  openEqEditor={tutorial.openEqEditor}
  closeEqEditor={tutorial.closeEqEditor}
/>

<style>
  .actions {
    display: flex;
    gap: 0.5rem;
  }
  .heading {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    box-shadow: var(--shadow-sm);
    border-radius: var(--radius-lg);
    background-color: var(--color-surface);
  }
  .padding {
    padding: 1rem;
  }

  pre {
    width: 100%;
    overflow-x: auto;
    font-size: 0.825rem;
  }
</style>
