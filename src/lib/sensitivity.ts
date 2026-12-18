/**
 * The `sensitivity` analysis: scaled sensitivities ∂ln y/∂ln p of one output
 * at one time, for every parameter and every initial value, from one taped
 * run and one backward (mxlweb-core's discrete adjoint).
 */
import type { ModelBuilderBase } from "@computational-biology-aachen/mxlweb-core";
import {
  adjointGradient,
  adjointTree,
  radau5Tolerances,
} from "@computational-biology-aachen/mxlweb-core/analysis";
import type { SensitivityEntry } from "./analyses";
import type { Job } from "./analysisRunner";

/** `runValidation`'s default tolerances (rtol = atol), which the other analyses run at. */
const TOLERANCE = 1e-8;

/**
 * One sensitivity: ∂ln y/∂ln p if `scaled`, else (y below the solver's
 * tolerance, {@link scaledSensitivity}) the unscaled ∂y/∂ln p = (∂y/∂p) p;
 * `value` is `undefined` where it isn't defined.
 */
export type ScaledSensitivity = { value: number | undefined; scaled: boolean };
export type Sensitivity = { name: string } & ScaledSensitivity;

/** The tolerances the run used, and the output's max |y| over the run's rows. */
export type OutputTolerance = { atol: number; rtol: number; scale: number };

/** Both groups by descending magnitude, the unscaled ones after, the undefined ones last. */
export type Sensitivities = {
  /** The output's value y at the entry's time. */
  y: number;
  /** False: |y| is below the solver's tolerance, the values are unscaled. */
  scaled: boolean;
  parameters: Sensitivity[];
  initialValues: Sensitivity[];
};

/**
 * Whether y is above solver noise: |y| > max(atol, rtol scale). Known limit:
 * atol is in the output's units, so the threshold is too.
 */
export function resolved(y: number, { atol, rtol, scale }: OutputTolerance) {
  return Math.abs(y) > Math.max(atol, rtol * scale);
}

/**
 * ∂ln y/∂ln p = (∂y/∂p) p / y; undefined at p = 0. An output that isn't
 * {@link resolved} (y = 0 included) gets the unscaled (∂y/∂p) p instead:
 * dividing by solver noise would blow the value up.
 */
export function scaledSensitivity(
  gradient: number,
  p: number,
  y: number,
  tolerance: OutputTolerance,
): ScaledSensitivity {
  const scaled = resolved(y, tolerance);
  if (p === 0) return { value: undefined, scaled };
  const value = scaled ? (gradient * p) / y : gradient * p;
  return { value: Number.isFinite(value) ? value : undefined, scaled };
}

/** By descending magnitude, the unscaled ones after, the undefined ones last (all stable). */
export function byMagnitude(sensitivities: Sensitivity[]): Sensitivity[] {
  const rank = ({ value, scaled }: Sensitivity): [number, number] =>
    value === undefined ? [0, 0] : [scaled ? 2 : 1, Math.abs(value)];
  return sensitivities.toSorted((a, b) => {
    const [ga, ma] = rank(a);
    const [gb, mb] = rank(b);
    return gb - ga || mb - ma;
  });
}

/**
 * What the sensitivities are taken with respect to, with its values. An NN
 * block's weights, biases and scale are left out (a block is one unit), and so
 * is an initial value computed by an assignment: it isn't independent, the
 * gradients of the parameters it reads include it.
 */
export function sensitivityInputs(model: ModelBuilderBase): {
  parameters: Map<string, number>;
  initialValues: Map<string, number>;
} {
  const scales = model.nnBlockScaleParameterNames();
  return {
    parameters: new Map(
      [...model.parameters]
        .filter(([name]) => !model.nnWeights.has(name) && !scales.has(name))
        .map(([name, { value }]) => [name, value]),
    ),
    initialValues: new Map(
      [...model.variables].flatMap(([name, { value }]) =>
        typeof value === "number" ? [[name, value]] : [],
      ),
    ),
  };
}

/** The entry's sensitivities on a snapshot of `model`. */
export function sensitivityJob(
  entry: SensitivityEntry,
  model: ModelBuilderBase,
): Job<Sensitivities> {
  const { output, time, method } = entry;
  const { parameters, initialValues } = sensitivityInputs(model);
  const snapshot = model.clone();
  const outputs = [...snapshot.getNames(), ...snapshot.derivedNames()];
  if (!outputs.includes(output)) {
    throw new Error(
      `Output "${output}" does not exist in the model. Available outputs: ${outputs.join(", ")}`,
    );
  }
  if (!(time > 0)) throw new Error("The time must be positive");
  return {
    async run({ pool }) {
      const [rtol, atol] =
        method === "radau5"
          ? radau5Tolerances(TOLERANCE, TOLERANCE)
          : [TOLERANCE, TOLERANCE];
      const tree = adjointTree(
        { run: { simulate: { kind: "timeCourse", tEval: [time] } } },
        {
          modelFor: () => snapshot.clone(),
          solver: { method, rtol, atol },
          derived: [output],
        },
      );
      const { result, gradient } = await pool.runAdjoint(tree.req, {
        observables: tree.observables,
        scenarioOf: tree.order.map((piece) => piece.node.id),
        cotangents: { run: { time: [time], values: { [output]: [1] } } },
      });
      // the output per row; the last row is the state at `time` (the run
      // also records its start)
      const { varNames, parNames, derivedNames, derived } =
        tree.order[0].structure;
      const column = [...varNames, ...derivedNames].indexOf(output);
      const ys = result.tLocal.map((t, r) => {
        const x = result.x.slice(
          r * varNames.length,
          (r + 1) * varNames.length,
        );
        const p = result.p.slice(
          r * parNames.length,
          (r + 1) * parNames.length,
        );
        return [...x, ...derived(t, x, p)][column];
      });
      const y = ys.at(-1)!;
      if (!Number.isFinite(y)) {
        throw new Error(`"${output}" is ${y} at t = ${time}`);
      }
      // the accuracy asked for: RADAU5's are only rescaled to give it
      const tolerance = {
        atol: TOLERANCE,
        rtol: TOLERANCE,
        scale: Math.max(...ys.map(Math.abs)),
      };
      const sensitivities = (inputs: Map<string, number>) => {
        const names = [...inputs.keys()];
        const slopes = adjointGradient(tree, gradient, names);
        return byMagnitude(
          names.map((name, i) => ({
            name,
            ...scaledSensitivity(slopes[i], inputs.get(name)!, y, tolerance),
          })),
        );
      };
      return {
        y,
        scaled: resolved(y, tolerance),
        parameters: sensitivities(parameters),
        initialValues: sensitivities(initialValues),
      };
    },
  };
}
