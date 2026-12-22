<!--
 @component
 A model's events, read-only: when each one fires and what it assigns.
-->
<script lang="ts">
  import { Math } from "@computational-biology-aachen/design";
  import type { EventTex } from "@computational-biology-aachen/mxlweb-core";

  let { events }: { events: EventTex[] } = $props();
</script>

<p class="note">Events can't be edited here.</p>

<div class="rtable">
  <table>
    <thead>
      <tr>
        <th>Name</th>
        <th>When</th>
        <th>Assignments</th>
      </tr>
    </thead>
    <tbody>
      {#each events as event (event.id)}
        <tr>
          <td data-label="Name">{event.name}</td>
          <td data-label="When">
            <div class="eq-scroll">
              <Math
                tex={event.when}
                fontSize="0.75rem"
                display={false}
              />
            </div>
          </td>
          <td data-label="Assignments">
            {#each event.assignments as assignment (assignment)}
              <div class="eq-scroll">
                <Math
                  tex={assignment}
                  fontSize="0.75rem"
                  display={false}
                />
              </div>
            {/each}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .note {
    padding: 1rem 1rem 0;
    color: var(--color-text-muted);
  }

  .eq-scroll {
    overflow-x: auto;
  }

  .rtable {
    container-type: inline-size;
  }

  table {
    border-collapse: collapse;
    width: 100%;
    table-layout: fixed;
    text-align: left;
    text-indent: 0;
  }

  th {
    background-color: #e5e7eb;
    padding: 1rem 1.5rem;
    font-weight: var(--weight-bold);
    font-size: 0.75rem;
    line-height: 1rem;
    text-transform: uppercase;
  }

  th:first-of-type {
    width: 20%;
  }

  td {
    padding: 1rem 1.5rem;
    overflow-wrap: anywhere;
  }

  /* As in the other tables: cards labelled from data-label when narrow. */
  @container (width < 48rem) {
    table,
    tbody,
    tr,
    td {
      display: block;
    }

    thead {
      display: none;
    }

    tr {
      margin: 1rem;
      box-shadow: var(--shadow-sm);
      border: var(--border);
      border-radius: 0.5rem;
      padding: 0.5rem 1rem;
    }

    td {
      padding: 0.5rem 0;
    }

    td::before {
      display: block;
      margin-bottom: 0.25rem;
      content: attr(data-label);
      color: var(--color-text-muted);
      font-weight: var(--weight-bold);
      font-size: 0.75rem;
      line-height: 1rem;
      text-transform: uppercase;
    }
  }
</style>
