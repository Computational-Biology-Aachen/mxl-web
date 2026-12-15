/**
 * The dashboards' jobs against MxlPy: time course, PAM and parameter scan on a
 * model integrated with RADAU5 and one with LSODA, rtol = atol = 1e-10 on both
 * sides, compared at the requested times. Every variable and derived value must
 * agree to max_i |a_i - b_i| / max(|b_i|, 1e-12) <= 1e-5. One column can't:
 * in the dark, ebenhoeh2014's ATP synthase is at equilibrium, a net rate of
 * ~1e-3 left of fluxes that reach 1e3, so both sides only give the rounding of
 * the solve. It is compared relative to the column's maximum.
 *
 * The reference is `fixtures/mxlpyReference.json`, written by
 * `fixtures/make_mxlpy_reference.py`.
 */
import {
  canonicalIdentifier,
  type KineticModelBuilder,
} from "@computational-biology-aachen/mxlweb-core";
import {
  radau5Tolerances,
  type Executor,
} from "@computational-biology-aachen/mxlweb-core/analysis";
import { beforeAll, describe, expect, it } from "vitest";
import {
  parameterScanJob,
  timeCourseJob,
  type Method,
} from "../src/lib/analyses";
import { initModel as ebenhoeh2014 } from "../src/routes/models/ebenhoeh2014/model";
import { initModel as lotkaVolterra } from "../src/routes/models/lotka-volterra/model";
import reference from "./fixtures/mxlpyReference.json";
import { nodeExecutor, runJob } from "./runJob";

const TOL = 1e-10;
const MAX_ERROR = 1e-5;

type Columns = Record<string, number[]>;

let executor: Executor;

beforeAll(async () => {
  const wasm = await nodeExecutor();
  // The dashboards run at the engine's default tolerances
  executor = {
    run: (segment) => {
      const { method } = segment.solver;
      const [rtol, atol] =
        method === "radau5" ? radau5Tolerances(TOL, TOL) : [TOL, TOL];
      return wasm.run({ ...segment, solver: { method, rtol, atol } });
    },
  };
});

/** A reference's columns under the site's (canonical) ids. */
const canonical = (columns: Columns): Columns =>
  Object.fromEntries(
    Object.entries(columns).map(([k, v]) => [
      k === "time" ? k : canonicalIdentifier(k),
      v,
    ]),
  );

/**
 * The largest relative error over every column of the reference; `toMax`
 * columns relative to their maximum.
 */
function maxError(got: Columns, want: Columns, toMax: string[] = []) {
  const worst = { column: "", error: 0 };
  for (const [column, b] of Object.entries(canonical(want))) {
    const a = got[column];
    expect(a, column).toHaveLength(b.length);
    const floor = toMax.includes(column) ? Math.max(...b.map(Math.abs)) : 1e-12;
    b.forEach((bi, i) => {
      const error = Math.abs(a[i] - bi) / Math.max(Math.abs(bi), floor);
      if (!(error <= worst.error)) Object.assign(worst, { column, error });
    });
  }
  return worst;
}

const CASES: {
  name: keyof typeof reference;
  model: () => KineticModelBuilder;
  /** Columns at equilibrium during the PAM protocol. */
  atEquilibrium?: string[];
}[] = [
  {
    name: "ebenhoeh2014",
    model: ebenhoeh2014,
    atEquilibrium: ["atp_synthase"],
  },
  { name: "lotka-volterra", model: lotkaVolterra },
];

describe.each(CASES)(
  "$name matches MxlPy",
  ({ name, model, atEquilibrium }) => {
    const want = reference[name];
    const base = { id: 0, method: want.method as Method, timeoutInSeconds: 60 };

    it("time course", async () => {
      const { tEnd, nTimePoints, columns } = want.timeCourse;
      const { frame, variables, derived } = await runJob(
        timeCourseJob(
          { ...base, kind: "simulation", tEnd, nTimePoints },
          model(),
        ),
        executor,
      );
      expect(Object.keys(canonical(columns)).toSorted()).toEqual(
        ["time", ...variables, ...derived].toSorted(),
      );
      const worst = maxError(frame, columns);
      console.info(name, "time course", worst);
      expect(worst.error, worst.column).toBeLessThanOrEqual(MAX_ERROR);
    });

    it("PAM protocol", async () => {
      const { ppfdKey, steps, nTimePoints, columns } = want.pam;
      const pamProtocol = [
        {
          steps: steps.map(([pfd, duration]) => ({ pfd, duration })),
          repetitions: 1,
        },
      ];
      const { frame } = await runJob(
        timeCourseJob(
          { ...base, kind: "pam", ppfdKey, pamProtocol, nTimePoints },
          model(),
        ),
        executor,
      );
      const worst = maxError(frame, columns, atEquilibrium);
      console.info(name, "PAM", worst);
      expect(worst.error, worst.column).toBeLessThanOrEqual(MAX_ERROR);
    });

    it("parameter scan", async () => {
      const { parameter, values, tEnd, columns } = want.scan;
      const { job, axis, variables, derived } = parameterScanJob(
        {
          ...base,
          kind: "parameterScan",
          parameter,
          min: values[0],
          max: values.at(-1)!,
          steps: values.length,
          mode: "finalValue",
          tEnd,
          tolerance: Infinity, // Lotka-Volterra oscillates
        },
        model(),
      );
      expect(axis.map((x) => x.toFixed(12))).toEqual(
        values.map((x) => x.toFixed(12)),
      );
      const points = (await runJob(job, executor)).flat();
      const got = Object.fromEntries(
        [...variables, ...derived].map((n, j) => [
          n,
          points.map((p) => p.values[j]),
        ]),
      );
      const worst = maxError(got, columns);
      console.info(name, "scan", worst);
      expect(worst.error, worst.column).toBeLessThanOrEqual(MAX_ERROR);
    });
  },
);
