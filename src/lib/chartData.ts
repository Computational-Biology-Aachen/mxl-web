import type { ViewSettings } from "./analyses";

export function normalizeToMax(data: number[]): number[] {
  const max = Math.max(...data);
  if (max === 0 || !isFinite(max)) return data;
  return data.map((v) => v / max);
}

/**
 * The line datasets a view shows: every variable, the derived values with
 * `showDerived`, only `selectedKeys` if set, `normalizedKeys` scaled to max 1.
 */
export function lineDatasets(
  column: (name: string) => number[],
  variables: string[],
  derived: string[],
  view: ViewSettings,
  displayNames: Map<string, string>,
): { label: string; data: number[] }[] {
  const names = view.showDerived ? [...variables, ...derived] : variables;
  return names
    .filter((name) => !view.selectedKeys || view.selectedKeys.includes(name))
    .map((name) => {
      const label = displayNames.get(name) ?? name;
      return view.normalizedKeys?.includes(name)
        ? { label: `Norm(${label})`, data: normalizeToMax(column(name)) }
        : { label, data: column(name) };
    });
}
