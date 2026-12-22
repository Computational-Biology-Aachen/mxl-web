<script lang="ts">
  import { closeContainer } from "#lib/closeContainer.js";
  import TableAssignments from "#lib/TableAssignment.svelte";
  import TableEvents from "#lib/TableEvents.svelte";
  import TableNNBlocks from "#lib/TableNNBlocks.svelte";
  import TableParameters from "#lib/TableParameters.svelte";
  import TableReactions from "#lib/TableReactions.svelte";
  import TableReadouts from "#lib/TableReadout.svelte";
  import TableVariables from "#lib/TableVariables.svelte";
  import {
    Button,
    Div,
    Icon,
    Row,
    Tabs,
  } from "@computational-biology-aachen/design";
  import {
    defaultTexName,
    defaultValue,
    KineticModelBuilder,
  } from "@computational-biology-aachen/mxlweb-core";
  import EditorTutorial from "./EditorTutorial.svelte";
  import { ModelView } from "./modelView";
  import { buildEditorTutorial } from "./tutorial";

  let {
    parent,
    onSave,
    popovertarget,
  }: {
    parent: KineticModelBuilder;
    onSave: (fn: KineticModelBuilder) => void;
    popovertarget: string;
  } = $props();

  // NN block weights/biases/scale live in the same `parent.parameters` map
  // as ordinary entries (no other marker distinguishes them) — but this
  // array feeds `ModelView.toBuilder()` on Save, which must round-trip
  // every entry's *current* value (including a fitted weight) untouched.
  // Excluding block-owned entries here would silently drop those values
  // from the rebuilt model instead of just hiding their rows, so the
  // exclusion happens downstream, inside TableParameters itself (ADR 0005
  // §2.1.3 is a display/editability rule, not a data-flow one). Reactions
  // are unaffected by this — an NN block no longer generates one at all,
  // for any mechanism (NNBlockConfig.mechanism's doc comment), so
  // `parent.reactions` is always purely hand-authored.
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
  let reactions = $derived(
    parent.reactions
      .entries()
      .map(([name, rxn]) => {
        return {
          ...rxn,
          id: name,
          texName: rxn.texName || defaultTexName(rxn.displayName || name),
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
  // Weights/biases live in `parent.nnWeights`, structurally separate from
  // `parent.parameters` (mxl-schemas nn_blocks v2) — carried through
  // unchanged so every reactive rebuild (`modelView.toBuilder()`, not just
  // explicit Save) preserves a block's actual, possibly fitted, values
  // instead of silently Glorot-reinitializing them on every render.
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
    new ModelView(
      parameters,
      variables,
      assignments,
      reactions,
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
      comp: TableVariables,
      icon: "variable_add", //
    },
    {
      name: "Parameters",
      comp: TableParameters,
      icon: "tune",
    },
    {
      name: "Assignments",
      comp: TableAssignments,
      icon: "expand",
    },
    {
      name: "Reactions",
      comp: TableReactions,
      icon: "rebase_edit",
    },
    {
      name: "NN Blocks",
      comp: TableNNBlocks,
      icon: "model_training",
    },
    {
      name: "Readouts",
      comp: TableReadouts,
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
    hasReactions: true,
    selectTab: (name) => {
      const tab = tabs.find((t) => t.name === name);
      if (tab) activeTab = tab.name;
    },
    getAssignments: () => assignments,
    setAssignments: (next) => (assignments = next as typeof assignments),
  });
</script>

<Div>
  <Row
    stack
    justify="between"
    gap="0.5rem"
  >
    <hgroup>
      <h2>Model Details</h2>
      <p>
        Review and edit model structure, biological variables, and kinetic
        parameters.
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
        {:else}
          <cur.comp
            bind:variables={variables}
            bind:parameters={parameters}
            bind:assignments={assignments}
            bind:reactions={reactions}
            bind:nnBlocks={nnBlocks}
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
</Div>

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
