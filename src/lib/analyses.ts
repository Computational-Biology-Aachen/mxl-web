/**
 * A dashboard analysis is an {@link AnalysisEntry} (what to run) plus its
 * {@link ViewSettings} (how to show it). Only the entry and the live model
 * re-run an analysis; view settings never do. Both are plain JSON.
 *
 * Every entry kind lowers to (a part of) an mxlweb-core `Validation`, run by
 * `runValidation` on the page's analysis pool (see `analysisRunner.ts`).
 */
import type {
  ModelBuilderBase,
  SteadyStateModelBuilder,
} from "@computational-biology-aachen/mxlweb-core";
import {
  runValidation,
  type Executor,
  type Scan,
  type Simulation,
  type Validation,
  type ValidationModel,
  type ValidationResult,
} from "@computational-biology-aachen/mxlweb-core/analysis";
import {
  expandProtocol,
  type PamGroup,
} from "@computational-biology-aachen/mxlweb-core/pam";
import { batchedJob, type Job } from "./analysisRunner";
import { linspace } from "./utils";

/** The WASM integration methods of the C op-tree executor. */
export type Method =
  "radau5" | "dop853" | "dopri5" | "lsoda" | "cvode_bdf" | "cvode_adams";

export const METHODS: { id: Method; label: string }[] = [
  { id: "radau5", label: "RADAU5" },
  { id: "dop853", label: "DOP853" },
  { id: "dopri5", label: "DOPRI5" },
  { id: "lsoda", label: "LSODA" },
  { id: "cvode_bdf", label: "CVODE BDF" },
  { id: "cvode_adams", label: "CVODE Adams" },
];

/** The methods with a discrete adjoint (mxlweb-core's `treeAdjoint.ts`). */
export type AdjointMethod = Exclude<Method, "dop853" | "dopri5">;

export const ADJOINT_METHODS = METHODS.filter(
  (m): m is { id: AdjointMethod; label: string } =>
    m.id !== "dop853" && m.id !== "dopri5",
);

type EntryBase = {
  id: number;
  method: Method;
  timeoutInSeconds: number;
};

export type SimulationEntry = EntryBase & {
  kind: "simulation";
  tEnd: number;
  nTimePoints: number;
};

export type ParameterScanEntry = EntryBase & {
  kind: "parameterScan";
  parameter: string;
  min: number;
  max: number;
  steps: number;
  /**
   * `finalValue`: simulate to `tEnd` and keep a point iff its last step moved
   * less than `tolerance` (L2), else NaN. `steadyState`: the C steady-state
   * search at `steadyStateTol`; a failed point is NaN.
   */
  mode: "finalValue" | "steadyState";
  tEnd: number;
  tolerance: number;
  /** The steady-state search's own tolerance; absent: the engine's default. */
  steadyStateTol?: number;
};

export type PamEntry = EntryBase & {
  kind: "pam";
  ppfdKey: string;
  fluoKey?: string;
  pamProtocol: PamGroup[];
  /** Output points per protocol step. */
  nTimePoints: number;
};

/**
 * Ecological outcome heatmap: the two swept parameters, their ranges and step
 * counts. The classification itself reads the tripartite-ph model's variable
 * names (`OutcomeHeatmap.svelte`).
 */
export type OutcomeHeatmapEntry = EntryBase & {
  kind: "outcomeHeatmap";
  xParameter: string;
  xMin: number;
  xMax: number;
  xSteps: number;
  yParameter: string;
  yMin: number;
  yMax: number;
  ySteps: number;
  tEnd: number;
};

/**
 * Scaled sensitivities ∂ln y/∂ln p of one output at one time, for every
 * parameter and initial value (`sensitivity.ts`).
 */
export type SensitivityEntry = EntryBase & {
  kind: "sensitivity";
  method: AdjointMethod;
  /** A variable or derived value. */
  output: string;
  /** The time y is read at; the simulation ends there. */
  time: number;
};

export type AnalysisEntry =
  | SimulationEntry
  | ParameterScanEntry
  | PamEntry
  | OutcomeHeatmapEntry
  | SensitivityEntry;

export type LineDisplay = "current" | "last" | "first";

export type ViewSettings = {
  title: string;
  idx: number;
  span: number;
  col?: number;
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  selectedKeys?: string[];
  normalizedKeys?: string[];
  showDerived?: boolean;
  lineDisplay?: LineDisplay;
};

export type Analysis<E extends AnalysisEntry = AnalysisEntry> = {
  entry: E;
  view: ViewSettings;
};
export type Analyses = Analysis[];

/**
 * Steady-state (algebraic) models: a sweep of one parameter axis, evaluated
 * by `runValidation` on the `SteadyStateModelBuilder` (no solver, no pool).
 */
export type SteadyStateEntry = {
  kind: "steadyState";
  id: number;
  parameter: string;
  min: number;
  max: number;
  steps: number;
};
export type SteadyStateAnalysis = {
  entry: SteadyStateEntry;
  view: ViewSettings;
};
export type SteadyStateAnalyses = SteadyStateAnalysis[];

/** Points per `runValidation` call of a scan, so charts fill as they go. */
export const SCAN_BATCH = 16;

/**
 * A `finalValue` scan point compares the state at `tEnd` with the one a
 * 1000-point grid earlier, as the worker-based scan did.
 */
const FINAL_VALUE_GRID = 1000;

/** Columns over time (`time` plus every variable and derived value). */
export type Frame = Record<string, number[]>;

/** The frame of `scenario`, restricted to `names`. */
function frameOf(
  result: ValidationResult,
  scenario: string,
  names: string[],
): Frame {
  return Object.fromEntries(
    ["time", ...names].map((n) => [n, result.column(`${scenario}.${n}`)]),
  );
}

/**
 * A copy of `model` for a run. The analysis engine binds `parameters` only, so
 * an NN block's weights and biases become ordinary parameters here (codegen
 * addresses them by name, after the parameters, either way).
 */
export function snapshotOf<M extends ModelBuilderBase>(model: M): M {
  const snapshot = model.clone() as M;
  for (const [name, value] of snapshot.nnWeights) {
    snapshot.parameters.set(name, { value });
  }
  snapshot.nnWeights.clear();
  return snapshot;
}

const spec = (parts: Partial<Validation>): Validation => ({
  id: "dashboard",
  title: "",
  plots: [],
  ...parts,
});

export function simulationSpec(entry: SimulationEntry): Validation {
  return spec({
    scenarios: {
      run: {
        simulate: {
          kind: "timeCourse",
          tEval: linspace(0, entry.tEnd, Math.max(2, entry.nTimePoints)),
        },
      },
    },
  });
}

/** The PAM protocol (PamGroups, expanded) as a protocol simulation. */
export function pamSimulation(entry: PamEntry): Simulation {
  let t = 0;
  const steps = expandProtocol(entry.pamProtocol, entry.ppfdKey).map((s) => {
    const duration = s.t_end - t;
    t = s.t_end;
    return { duration, set: { [entry.ppfdKey]: s[entry.ppfdKey] } };
  });
  return {
    kind: "protocol",
    steps,
    pointsPerStep: Math.max(1, entry.nTimePoints - 1),
  };
}

export function pamSpec(entry: PamEntry): Validation {
  return spec({ scenarios: { run: { simulate: pamSimulation(entry) } } });
}

const SCAN = "scan";

/** One batch of a parameter scan, as a `Scan` over `values`. */
export function parameterScanSpec(
  entry: ParameterScanEntry,
  values: number[],
): Validation {
  const simulate: Scan["simulate"] =
    entry.mode === "steadyState"
      ? {
          kind: "steadyState",
          ...(entry.steadyStateTol === undefined
            ? {}
            : { tol: entry.steadyStateTol }),
        }
      : {
          kind: "timeCourse",
          tEval: [
            (entry.tEnd * (FINAL_VALUE_GRID - 2)) / (FINAL_VALUE_GRID - 1),
            entry.tEnd,
          ],
        };
  return spec({
    scans: {
      [SCAN]: {
        over: { [entry.parameter]: values },
        x: values.map((_, i) => i),
        columns: [],
        simulate,
        allowFailure: true,
      },
    },
  });
}

/** One batch of heatmap points, each an `[x, y]` pair, simulated to `tEnd`. */
export function outcomeHeatmapSpec(
  entry: OutcomeHeatmapEntry,
  points: [number, number][],
): Validation {
  const over =
    entry.xParameter === entry.yParameter
      ? { [entry.xParameter]: points.map(([x]) => x) }
      : {
          [entry.xParameter]: points.map(([x]) => x),
          [entry.yParameter]: points.map(([, y]) => y),
        };
  return spec({
    scans: {
      [SCAN]: {
        over,
        x: points.map((_, i) => i),
        columns: [],
        simulate: { kind: "timeCourse", tEval: [entry.tEnd] },
        allowFailure: true,
      },
    },
  });
}

export function steadyStateSpec(
  entry: SteadyStateEntry,
  values: number[],
): Validation {
  return spec({
    scans: {
      [SCAN]: {
        over: { [entry.parameter]: values },
        x: values.map((_, i) => i),
        columns: [],
        simulate: { kind: "steadyState" },
        allowFailure: true,
      },
    },
  });
}

function checkParameter(model: ModelBuilderBase, parameter: string) {
  if (!model.parameters.has(parameter)) {
    throw new Error(
      `Parameter "${parameter}" does not exist in the model. Available parameters: ${[...model.parameters.keys()].join(", ")}`,
    );
  }
}

const scanPoint = (i: number) => `${SCAN}_${i}`;

/**
 * `runValidation` on any dashboard model: mxl-web's ODE models
 * (`OdeModelBuilder`) run as kinetic ones do, the engine only needs the
 * `ModelBuilderBase` surface for time courses, protocols and scans.
 */
export function run(
  spec: Validation,
  model: ModelBuilderBase,
  executor: Executor,
  options: { method?: Method; concurrency?: number } = {},
): Promise<ValidationResult> {
  return runValidation(spec, model as ValidationModel, executor, options);
}

/** A time course's columns, with the snapshot's variable and derived names. */
export type TimeCourse = {
  frame: Frame;
  variables: string[];
  derived: string[];
};

/** A time course (simulation or PAM) of a snapshot of `model`. */
export function timeCourseJob(
  entry: SimulationEntry | PamEntry,
  model: ModelBuilderBase,
): Job<TimeCourse> {
  const snapshot = snapshotOf(model);
  const variables = snapshot.getNames();
  const derived = snapshot.derivedNames();
  const validation =
    entry.kind === "simulation" ? simulationSpec(entry) : pamSpec(entry);
  return {
    async run({ executor, concurrency }) {
      const result = await run(validation, snapshot, executor, {
        method: entry.method,
        concurrency,
      });
      const frame = frameOf(result, "run", [...variables, ...derived]);
      return { frame, variables, derived };
    },
  };
}

/** One finished scan point: its values in `names` order, or why it's NaN. */
export type ScanPoint = { values: number[]; status: "ok" | "failed" };

/**
 * The scan's points in batches of {@link SCAN_BATCH} (`job`), over `axis`.
 * Point values are in `[...variables, ...derived]` order. `finalValue` keeps
 * a point iff ‖x(tEnd) − x(prev)‖₂ over the variables is below the tolerance.
 */
export function parameterScanJob(
  entry: ParameterScanEntry,
  model: ModelBuilderBase,
) {
  const snapshot = snapshotOf(model);
  checkParameter(snapshot, entry.parameter);
  const variables = snapshot.getNames();
  const derived = snapshot.derivedNames();
  const names = [...variables, ...derived];
  const values = linspace(entry.min, entry.max, entry.steps);
  const failed = (): ScanPoint => ({
    values: names.map(() => NaN),
    status: "failed",
  });
  const job = batchedJob(values, SCAN_BATCH, async (batch, _start, ctx) => {
    const result = await run(
      parameterScanSpec(entry, batch),
      snapshot,
      ctx.executor,
      { method: entry.method, concurrency: ctx.concurrency },
    );
    return batch.map((_, i): ScanPoint => {
      const frame = frameOf(result, scanPoint(i), names);
      const last = frame.time.length - 1;
      const row = names.map((n) => frame[n][last]);
      if (variables.some((n) => !Number.isFinite(frame[n][last]))) {
        return failed();
      }
      if (entry.mode === "steadyState") return { values: row, status: "ok" };
      const norm = Math.sqrt(
        variables.reduce(
          (sum, n) => sum + (frame[n][last] - frame[n][last - 1]) ** 2,
          0,
        ),
      );
      return norm < entry.tolerance ? { values: row, status: "ok" } : failed();
    });
  });
  return { job, axis: values, variables, derived };
}

/** Every grid point `[x, y]`, y-major (row i = y value i). */
export function heatmapPoints(entry: OutcomeHeatmapEntry): [number, number][] {
  const xs = linspace(entry.xMin, entry.xMax, entry.xSteps);
  const ys = linspace(entry.yMin, entry.yMax, entry.ySteps);
  return ys.flatMap((y) => xs.map((x): [number, number] => [x, y]));
}

/** The final values of `outputs` per heatmap point (NaN where it failed). */
export function outcomeHeatmapJob(
  entry: OutcomeHeatmapEntry,
  model: ModelBuilderBase,
  outputs: string[],
) {
  const snapshot = snapshotOf(model);
  return batchedJob(
    heatmapPoints(entry),
    SCAN_BATCH,
    async (batch, _start, ctx) => {
      const result = await run(
        outcomeHeatmapSpec(entry, batch),
        snapshot,
        ctx.executor,
        { method: entry.method, concurrency: ctx.concurrency },
      );
      return batch.map((_, i) => {
        const frame = frameOf(result, scanPoint(i), outputs);
        return outputs.map((n) => frame[n][frame[n].length - 1]);
      });
    },
  );
}

/** A sweep's outputs (the model's assignments), one column each. */
export type SteadyStateSweep = {
  axis: number[];
  outputs: string[];
  columns: Record<string, number[]>;
};

/** Evaluates a steady-state model's assignments over the sweep axis. */
export async function runSteadyStateSweep(
  entry: SteadyStateEntry,
  model: SteadyStateModelBuilder,
): Promise<SteadyStateSweep> {
  checkParameter(model, entry.parameter);
  const axis = linspace(entry.min, entry.max, entry.steps);
  const outputs = model.sortDependencies();
  const result = await runValidation(
    steadyStateSpec(entry, axis),
    model,
    NO_EXECUTOR,
  );
  const frames = axis.map((_, i) => frameOf(result, scanPoint(i), outputs));
  return {
    axis,
    outputs,
    columns: Object.fromEntries(
      outputs.map((n) => [n, frames.map((f) => f[n][0])]),
    ),
  };
}

/** A steady-state model is evaluated without integrating. */
const NO_EXECUTOR: Executor = {
  run() {
    throw new Error("A steady-state model doesn't integrate");
  },
};
