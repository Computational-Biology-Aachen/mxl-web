<!--
 @component
 Scaled sensitivities ∂ln y/∂ln p of one output at one time (the unscaled
 ∂y/∂ln p if y is below the solver's tolerance), as two ranked tables (parameters, initial values) with a bar from zero per row: left and
 "−" is negative, right and "+" positive. All bars share one scale. Re-runs
 when its entry or the model version changes.
-->

<script lang="ts">
  import type { ModelBuilderBase } from "@computational-biology-aachen/mxlweb-core";
  import { SimErrDisplay } from "@computational-biology-aachen/mxlweb-core/fit";
  import type { SensitivityEntry } from "./analyses";
  import type { AnalysisRunner, RunError } from "./analysisRunner";
  import { rerunAnalysis } from "./rerun.svelte";
  import { sensitivityJob, type Sensitivities } from "./sensitivity";

  let {
    model,
    modelVersion,
    entry,
    runner,
  }: {
    model: ModelBuilderBase;
    modelVersion: number;
    entry: SensitivityEntry;
    runner: AnalysisRunner;
  } = $props();

  const uid = $props.id();

  let loading = $state(true);
  let err = $state<RunError | undefined>(undefined);
  /** The last result, with what it is of: it stays up while the next one runs. */
  let shown = $state.raw<
    (Sensitivities & { output: string; time: number }) | undefined
  >(undefined);

  rerunAnalysis({
    runner: () => runner,
    entry: () => entry,
    modelVersion: () => modelVersion,
    start: () => {
      loading = true;
      err = undefined;
      const { output, time } = entry;
      return {
        job: sensitivityJob(entry, model),
        onResult: (r) => {
          shown = { ...r, output, time };
          loading = false;
        },
      };
    },
    onError: (e) => {
      err = e;
      loading = false;
    },
  });

  let displayNames = $derived(model.getDisplayNames());
  const label = (name: string) => displayNames.get(name) ?? name;

  let groups = $derived(
    shown
      ? [
          { title: "Parameters", rows: shown.parameters },
          { title: "Initial values", rows: shown.initialValues },
        ].filter((g) => g.rows.length > 0)
      : [],
  );

  let largest = $derived(
    Math.max(
      0,
      ...groups.flatMap((g) => g.rows.map((r) => Math.abs(r.value ?? 0))),
    ),
  );

  /** The bar's length in percent of its half. */
  const length = (value: number) =>
    largest === 0 ? 0 : (100 * Math.abs(value)) / largest;

  function format(value: number): string {
    if (value === 0) return "0";
    const size = Math.abs(value);
    return (
      (value < 0 ? "−" : "+") +
      (size < 1e-3
        ? size.toExponential(2)
        : Number(size.toPrecision(3)).toString())
    );
  }
</script>

<div
  class="sensitivity"
  aria-busy={loading}
>
  {#if err}
    <SimErrDisplay err={err} />
  {:else if !shown}
    <p class="note">Computing sensitivities…</p>
  {:else}
    <p class="note">
      Scaled sensitivities ∂ln y / ∂ln p of y = {label(shown.output)} at t = {shown.time},
      where y = {Number(shown.y.toPrecision(4))}
      {#if !shown.scaled}
        <br />y is below solver tolerance, so these are the unscaled ∂y / ∂ln p.
      {/if}
    </p>
    <div
      class="groups"
      class:stale={loading}
    >
      {#each groups as group, i (group.title)}
        <section>
          <h4 id="{uid}-group-{i}">{group.title}</h4>
          <!-- Scrolls, so it must be reachable by keyboard -->
          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <div
            class="scroll"
            role="region"
            aria-labelledby="{uid}-group-{i}"
            tabindex="0"
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th
                    scope="col"
                    class="axis"
                  >
                    <span>−</span><span>0</span><span>+</span>
                  </th>
                  <th
                    scope="col"
                    class="value"
                  >
                    {shown.scaled ? "∂ln y / ∂ln p" : "∂y / ∂ln p"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {#each group.rows as { name, value, scaled } (name)}
                  <tr>
                    <th
                      scope="row"
                      title={name}
                    >
                      {label(name)}
                    </th>
                    <td class="track">
                      {#if value !== undefined}
                        <div
                          class="bar"
                          class:negative={value < 0}
                          style:width="{length(value) / 2}%"
                        ></div>
                      {/if}
                    </td>
                    <td class="value">
                      {#if value === undefined}
                        <span class="undefined">undefined</span>
                      {:else if scaled}
                        {format(value)}
                      {:else}
                        {format(value)}
                        <span class="unscaled">
                          below solver tolerance (unscaled)
                        </span>
                      {/if}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </section>
      {/each}
    </div>
  {/if}
</div>

<style>
  .sensitivity {
    width: 100%;
  }

  .note {
    margin: 0 0 var(--space-3);
    color: var(--color-text-muted);
    font-size: var(--text-sm);
  }

  .groups {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(22rem, 100%), 1fr));
    gap: var(--gap);
    transition: opacity var(--transition);
  }

  .stale {
    opacity: 0.5;
  }

  h4 {
    margin: 0 0 var(--space-1);
    font-weight: var(--weight-bold);
    font-size: var(--text-sm);
  }

  .scroll {
    max-block-size: min(18rem, 70vh);
    overflow: auto;
  }

  table {
    border-collapse: separate;
    border-spacing: 0;
    width: 100%;
    table-layout: fixed;
    font-size: var(--text-body);
  }

  thead {
    position: sticky;
    z-index: 1;
    inset-block-start: 0;
    background: var(--color-surface);
  }

  thead th {
    border-bottom: var(--border);
    color: var(--color-text-muted);
    font-weight: var(--weight-medium);
  }

  th,
  td {
    padding: var(--space-1) var(--space-2);
    text-align: start;
  }

  th:first-child {
    width: 38%;
  }

  tbody th {
    font-weight: normal;
    overflow-wrap: anywhere;
  }

  .axis {
    display: flex;
    justify-content: space-between;
    padding-inline: 0;
  }

  .value {
    width: 6rem;
    font-variant-numeric: tabular-nums;
    text-align: end;
    white-space: nowrap;
  }

  .undefined,
  .unscaled {
    color: var(--color-text-muted);
    font-style: italic;
  }

  .unscaled {
    display: block;
    font-size: var(--text-caption);
    white-space: normal;
  }

  /* The zero line runs down the middle of every row */
  .track {
    position: relative;
    background: linear-gradient(var(--slate-400), var(--slate-400)) center / 1px
      100% no-repeat;
    padding-inline: 0;
  }

  .bar {
    position: absolute;
    inset-block-start: calc(50% - 0.4375rem);
    inset-inline-start: 50%;
    border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
    background: var(--rwth-blue);
    min-width: 1px;
    height: 0.875rem;
  }

  .bar.negative {
    inset-inline: auto 50%;
    border-radius: var(--radius-sm) 0 0 var(--radius-sm);
    background: var(--rwth-bordeaux);
  }

  @media (forced-colors: active) {
    .bar {
      forced-color-adjust: none;
    }
  }
</style>
