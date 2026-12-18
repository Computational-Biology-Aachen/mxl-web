/**
 * The sensitivity analysis against finite differences of the same run, with
 * RADAU5 and LSODA at rtol = atol = 1e-12: lotka-volterra, and
 * dynamic-entrobactin, with derived outputs and initial values computed from
 * parameters. Every scaled sensitivity must agree to
 * |s - fd| / |fd| <= 1e-5 (none of them is ~0 here).
 *
 * fd is a fourth-order central difference in ln p. Its own error is estimated
 * per entry as |D(h) - D(h / 2)| / |D(h / 2)|: of a few steps the one with the
 * smallest estimate is used, which must be within the same bound (measured: <=
 * 1.3e-7 with RADAU5, <= 6.2e-6 with LSODA, whose runs are noisier).
 */
import type { KineticModelBuilder } from "@computational-biology-aachen/mxlweb-core";
import {
  radau5Tolerances,
  type AnalysisPool,
} from "@computational-biology-aachen/mxlweb-core/analysis";
import {
  Minus,
  Mul,
  Name,
} from "@computational-biology-aachen/mxlweb-core/mathml";
import { beforeAll, describe, expect, it } from "vitest";
import {
  ADJOINT_METHODS,
  type AdjointMethod,
  type SensitivityEntry,
} from "../src/lib/analyses";
import {
  byMagnitude,
  scaledSensitivity,
  sensitivityInputs,
  sensitivityJob,
} from "../src/lib/sensitivity";
import { initModel as entrobactin } from "../src/routes/models/dynamic-entrobactin/model";
import { initModel as lotkaVolterra } from "../src/routes/models/lotka-volterra/model";
import { initModel as nde } from "../src/routes/showcase/nde/model";
import { initModel as ude } from "../src/routes/showcase/ude/model";
import { nodePool, runPoolJob } from "./runJob";

const TOL = 1e-12;
const MAX_ERROR = 1e-5;
const STEPS = [4e-2, 2e-2, 1e-2, 4e-3, 1e-3, 4e-4];

let pool: AnalysisPool;

beforeAll(async () => {
  pool = await nodePool();
});

const entry = (parts: Partial<SensitivityEntry>): SensitivityEntry => ({
  kind: "sensitivity",
  id: 0,
  method: "radau5",
  timeoutInSeconds: 60,
  output: "Prey",
  time: 10,
  ...parts,
});

/** The entry's job at `TOL` (the analysis runs at the engine's default). */
const run = (e: SensitivityEntry, model: KineticModelBuilder) => {
  const [rtol, atol] =
    e.method === "radau5" ? radau5Tolerances(TOL, TOL) : [TOL, TOL];
  return runPoolJob(sensitivityJob(e, model), {
    ...pool,
    runAdjoint: (req, cot) => pool.runAdjoint({ ...req, rtol, atol }, cot),
  });
};

describe("against finite differences", () => {
  const models = [
    { name: "lotka-volterra", init: lotkaVolterra, time: 20 },
    { name: "dynamic-entrobactin", init: entrobactin, time: 5 },
  ];
  const outputs = [
    ["Prey", "Predator"],
    ["c_glutamicum", "mu_e_coli", "q_enterobactin_uptake_c_glutamicum"],
  ];
  const cases = models.flatMap((m, i) =>
    outputs[i].flatMap((output) =>
      (["radau5", "lsoda"] as AdjointMethod[]).map((method) => ({
        ...m,
        output,
        method,
      })),
    ),
  );

  it.each(cases)(
    "$name, $output with $method",
    async ({ init, time, output, method }) => {
      const e = entry({ output, time, method });
      const got = await run(e, init());
      const inputs = sensitivityInputs(init());
      for (const group of ["parameters", "initialValues"] as const) {
        expect(got[group].map((s) => s.name).sort()).toEqual(
          [...inputs[group].keys()].sort(),
        );
        for (const { name, value } of got[group]) {
          const at = async (factor: number) => {
            const model = init();
            const p = inputs[group].get(name)! * factor;
            if (group === "parameters") {
              model.updateParameter(name, { value: p });
            } else {
              model.updateVariable(name, { value: p });
            }
            return (await run(e, model)).y;
          };
          const difference = async (h: number) =>
            (8 * ((await at(1 + h)) - (await at(1 - h))) -
              ((await at(1 + 2 * h)) - (await at(1 - 2 * h)))) /
            (12 * h * got.y);
          let fd = NaN;
          let fdError = Infinity;
          for (const h of STEPS) {
            const half = await difference(h / 2);
            const estimate =
              Math.abs((await difference(h)) - half) / Math.abs(half);
            if (estimate < fdError) [fd, fdError] = [half, estimate];
          }
          const error = Math.abs(value! - fd) / Math.abs(fd);
          expect(fdError, `${name}: fd`).toBeLessThanOrEqual(MAX_ERROR);
          expect(error, name).toBeLessThanOrEqual(MAX_ERROR);
        }
      }
    },
    60_000,
  );
});

describe("undefined and unscaled sensitivities", () => {
  const tol = { atol: 1e-8, rtol: 1e-6, scale: 1e-3 };

  it("at p = 0, or without a finite gradient", () => {
    expect(scaledSensitivity(2, 3, 4, tol)).toEqual({
      value: 1.5,
      scaled: true,
    });
    expect(scaledSensitivity(0, 3, 4, tol)).toEqual({ value: 0, scaled: true });
    expect(scaledSensitivity(2, 0, 4, tol)).toEqual({
      value: undefined,
      scaled: true,
    });
    expect(scaledSensitivity(Infinity, 3, 4, tol)).toEqual({
      value: undefined,
      scaled: true,
    });
  });

  it("unscaled where y is below the solver's tolerance", () => {
    // max(atol, rtol scale) = max(1e-8, 1e-9) = 1e-8
    expect(scaledSensitivity(2, 3, 0, tol)).toEqual({
      value: 6,
      scaled: false,
    });
    expect(scaledSensitivity(2, 3, -1e-14, tol)).toEqual({
      value: 6,
      scaled: false,
    });
    // 1e-6 > 1e-8: well resolved
    expect(scaledSensitivity(2, 3, 1e-6, tol)).toEqual({
      value: 6e6,
      scaled: true,
    });
    // rtol scale wins over atol: 1e-6 * 1e3 = 1e-3 >= 1e-6
    expect(scaledSensitivity(2, 3, 1e-6, { ...tol, scale: 1e3 }).scaled).toBe(
      false,
    );
  });

  it("of a run: a zero parameter alone, every entry of a zero output unscaled", async () => {
    const model = lotkaVolterra();
    model.updateParameter("Delta", { value: 0 });
    const some = await run(entry({}), model);
    expect(some.scaled).toBe(true);
    expect(some.parameters.at(-1)).toEqual({
      name: "Delta",
      value: undefined,
      scaled: true,
    });
    expect(
      [...some.parameters.slice(0, -1), ...some.initialValues].every(
        (s) => s.scaled && Number.isFinite(s.value),
      ),
    ).toBe(true);

    model.updateVariable("Prey", { value: 0 });
    const none = await run(entry({}), model);
    expect(none.y).toBe(0);
    expect(none.scaled).toBe(false);
    // Delta and Prey's initial value are 0: undefined, the rest unscaled
    const undefinedOnes = [none.parameters, none.initialValues].map((group) =>
      group.filter((s) => s.value === undefined).map((s) => s.name),
    );
    expect(undefinedOnes).toEqual([["Delta"], ["Prey"]]);
    expect(
      [...none.parameters, ...none.initialValues].every((s) => !s.scaled),
    ).toBe(true);
  });
});

it("sorts by magnitude, the unscaled ones after, the undefined ones last", () => {
  const of = (...values: (number | undefined)[]) =>
    values.map((value, i) => ({ name: `p${i}`, value, scaled: i < 6 }));
  expect(
    byMagnitude(of(0.5, undefined, -2, 0, 1, undefined, 9, -10)).map(
      (s) => s.name,
    ),
  ).toEqual(["p2", "p4", "p0", "p3", "p7", "p6", "p1", "p5"]);
});

describe("what is listed", () => {
  it("no NN weights, biases or scales", async () => {
    for (const init of [ude, nde]) {
      const model = init();
      expect(model.nnWeights.size).toBeGreaterThan(0);
      const { parameters, initialValues } = sensitivityInputs(model);
      const scales = model.nnBlockScaleParameterNames();
      expect([...parameters.keys()]).toEqual(
        [...model.parameters.keys()].filter((k) => !scales.has(k)),
      );
      expect([...initialValues.keys()]).toEqual([...model.variables.keys()]);
    }
    const model = ude();
    const output = model.getNames()[0];
    const got = await run(entry({ output, time: 1 }), model);
    expect(got.parameters.length).toBeGreaterThan(0);
    expect(got.parameters.every((s) => !model.nnWeights.has(s.name))).toBe(
      true,
    );
  });

  it("no computed initial values; their parameters' gradients include them", async () => {
    const model = lotkaVolterra();
    // Predator(0) = Gamma Beta - Alpha Delta
    model.updateVariable("Predator", {
      value: new Minus([
        new Mul([new Name("Gamma"), new Name("Beta")]),
        new Mul([new Name("Alpha"), new Name("Delta")]),
      ]),
    });
    const got = await run(entry({ output: "Predator", time: 1e-6 }), model);
    expect(got.initialValues.map((s) => s.name)).toEqual(["Prey"]);
    // y ~ Predator(0) = 0.008 - 0.002, so ∂ln y/∂ln Gamma = 0.008 / 0.006
    const gamma = got.parameters.find((s) => s.name === "Gamma")!.value!;
    expect(Math.abs(gamma - 4 / 3) / (4 / 3)).toBeLessThan(1e-5);
  });
});

describe("errors", () => {
  it("rejects an unknown output and a time that isn't positive", () => {
    expect(() =>
      sensitivityJob(entry({ output: "nope" }), lotkaVolterra()),
    ).toThrow('Output "nope" does not exist');
    expect(() => sensitivityJob(entry({ time: 0 }), lotkaVolterra())).toThrow(
      "The time must be positive",
    );
  });

  it("offers only methods with an adjoint; another one's error surfaces", async () => {
    expect(ADJOINT_METHODS.map((m) => m.id)).toEqual([
      "radau5",
      "lsoda",
      "cvode_bdf",
      "cvode_adams",
    ]);
    const unsupported = entry({ method: "dop853" as AdjointMethod });
    await expect(run(unsupported, lotkaVolterra())).rejects.toThrow(
      /op-tree run failed/,
    );
  });

  it.each([
    {
      name: "an oversized tape",
      limit: { maxTapeBytes: 1 },
      error: "TapeTooLargeError",
    },
    {
      name: "a failed solve",
      limit: { nmax: 2 },
      error: "AdjointNodeFailedError",
    },
  ])("$name rejects with its own error", async ({ limit, error }) => {
    const job = sensitivityJob(entry({}), lotkaVolterra());
    await expect(
      runPoolJob(job, {
        ...pool,
        runAdjoint: (req, cot) => pool.runAdjoint({ ...req, ...limit }, cot),
      }),
    ).rejects.toMatchObject({
      name: error,
    });
  });
});
