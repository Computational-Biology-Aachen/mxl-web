import type { Executor } from "@computational-biology-aachen/mxlweb-core/analysis";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  heatmapPoints,
  outcomeHeatmapJob,
  parameterScanJob,
  parameterScanSpec,
  runSteadyStateSweep,
  timeCourseJob,
  type OutcomeHeatmapEntry,
  type ParameterScanEntry,
} from "../src/lib/analyses";
import { initModel as ebenhoeh2014 } from "../src/routes/models/ebenhoeh2014/model";
import { initModel as fvcb1980 } from "../src/routes/models/fvcb1980/model";
import { initModel as lotkaVolterra } from "../src/routes/models/lotka-volterra/model";
import { initModel as tripartitePh } from "../src/routes/models/tripartite-ph/model";
import { initModel as ude } from "../src/routes/showcase/ude/model";
import { nodeExecutor, runJob } from "./runJob";

let executor: Executor;

beforeAll(async () => {
  executor = await nodeExecutor();
});

const base = { id: 0, method: "radau5", timeoutInSeconds: 60 } as const;

describe("parameter scan", () => {
  const scan: ParameterScanEntry = {
    ...base,
    kind: "parameterScan",
    parameter: "PPFD",
    min: 100,
    max: 400,
    steps: 4,
    mode: "finalValue",
    tEnd: 10_000,
    tolerance: 1e-4,
  };

  it("the steady-state search agrees with the final value", async () => {
    const final = parameterScanJob(scan, ebenhoeh2014());
    const search = parameterScanJob(
      { ...scan, mode: "steadyState", steadyStateTol: 1e-8 },
      ebenhoeh2014(),
    );
    const a = (await runJob(final.job, executor)).flat();
    const b = (await runJob(search.job, executor)).flat();
    expect(a.map((p) => p.status)).toEqual(["ok", "ok", "ok", "ok"]);
    expect(b.map((p) => p.status)).toEqual(["ok", "ok", "ok", "ok"]);
    const error = Math.max(
      ...a.flatMap((p, i) =>
        p.values.map(
          (v, j) => Math.abs(b[i].values[j] - v) / Math.max(Math.abs(v), 1e-12),
        ),
      ),
    );
    expect(error).toBeLessThanOrEqual(1e-5);
  });

  it("the search has its own tolerance, by default the engine's", () => {
    const search = { ...scan, mode: "steadyState" } as const;
    const simulate = (e: ParameterScanEntry) =>
      parameterScanSpec(e, [1]).scans!.scan.simulate;
    expect(simulate(search)).toEqual({ kind: "steadyState" });
    expect(simulate({ ...search, steadyStateTol: 1e-9 })).toEqual({
      kind: "steadyState",
      tol: 1e-9,
    });
  });

  it("a point still moving at tEnd is NaN and failed", async () => {
    const { job } = parameterScanJob(
      { ...scan, parameter: "Alpha", min: 0.1, max: 0.5, tEnd: 100 },
      lotkaVolterra(),
    );
    const points = (await runJob(job, executor)).flat();
    expect(points.map((p) => p.status)).toEqual(Array(4).fill("failed"));
    expect(points.every((p) => p.values.every(Number.isNaN))).toBe(true);
  });

  it("reports its points in batches of 16", async () => {
    const starts: number[] = [];
    const { job } = parameterScanJob(
      { ...scan, parameter: "Alpha", min: 0.1, max: 0.5, steps: 20, tEnd: 1 },
      lotkaVolterra(),
    );
    await runJob(job, executor, ({ start }) => starts.push(start));
    expect(starts).toEqual([0, 16]);
  });

  it("compiles the model once over its batches", async () => {
    const model = lotkaVolterra();
    const { job } = parameterScanJob(
      { ...scan, parameter: "Alpha", min: 0.1, max: 0.5, steps: 20, tEnd: 1 },
      model,
    );
    const wat = vi.spyOn(Object.getPrototypeOf(model), "buildWat");
    try {
      await runJob(job, executor);
      expect(wat).toHaveBeenCalledTimes(1);
    } finally {
      wat.mockRestore();
    }
  });

  it("rejects an unknown parameter", () => {
    expect(() =>
      parameterScanJob({ ...scan, parameter: "nope" }, ebenhoeh2014()),
    ).toThrow('Parameter "nope" does not exist');
  });
});

it("the outcome heatmap's points match single runs", async () => {
  const entry: OutcomeHeatmapEntry = {
    ...base,
    kind: "outcomeHeatmap",
    xParameter: "mu_PS_max",
    xMin: 0.1,
    xMax: 0.8,
    xSteps: 3,
    yParameter: "pH",
    yMin: 5,
    yMax: 7,
    ySteps: 2,
    tEnd: 50,
  };
  const outputs = ["PublicMetabolizer", "Cheater"];
  const finals = (
    await runJob(outcomeHeatmapJob(entry, tripartitePh(), outputs), executor)
  ).flat();
  expect(finals).toHaveLength(6);
  const points = heatmapPoints(entry);
  for (const [k, [x, y]] of points.entries()) {
    const model = tripartitePh();
    for (const [name, value] of [
      ["mu_PS_max", x],
      ["pH", y],
    ] as const) {
      model.updateParameter(name, { ...model.parameters.get(name)!, value });
    }
    const { frame } = await runJob(
      timeCourseJob(
        { ...base, kind: "simulation", tEnd: 50, nTimePoints: 2 },
        model,
      ),
      executor,
    );
    outputs.forEach((name, j) => {
      const want = frame[name].at(-1)!;
      expect(Math.abs(finals[k][j] - want) / Math.abs(want)).toBeLessThan(1e-5);
    });
  }
});

it("a model with an NN block runs with its weights bound", async () => {
  const model = ude();
  expect(model.nnWeights.size).toBeGreaterThan(0);
  const weights = model.nnWeights.size;
  const { frame, variables, derived } = await runJob(
    timeCourseJob(
      { ...base, kind: "simulation", tEnd: 10, nTimePoints: 5 },
      model,
    ),
    executor,
  );
  for (const name of [...variables, ...derived]) {
    expect(frame[name].every(Number.isFinite), name).toBe(true);
  }
  expect(model.nnWeights.size).toBe(weights); // the live model is untouched
});

it("a steady-state sweep evaluates every assignment along its axis", async () => {
  const model = fvcb1980();
  const entry = {
    kind: "steadyState",
    id: 0,
    parameter: "Ci",
    min: 100,
    max: 1000,
    steps: 4,
  } as const;
  const { axis, outputs, columns } = await runSteadyStateSweep(entry, model);
  expect(axis).toEqual([100, 400, 700, 1000]);
  const all = new Function(
    `return (${model.buildJsDerived().allDerived})`,
  )() as (t: number, y: number[], p: number[]) => number[];
  axis.forEach((value, i) => {
    model.updateParameter("Ci", { ...model.parameters.get("Ci")!, value });
    const want = all(0, [], model.resolveParameters());
    expect(outputs.map((n) => columns[n][i])).toEqual(want);
  });
});
