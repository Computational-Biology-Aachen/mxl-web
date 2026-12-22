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
 * One sensitivity, {@link scaledSensitivity}: ∂ln y/∂ln p, or the unscaled
 * ∂y/∂ln p if {@link Sensitivities} isn't `scaled`; `undefined` where it
 * isn't defined.
 */
export type Sensitivity = { name: string; value: number | undefined };

/** The tolerances the run used, and the output's max |finite y| over the run's rows. */
export type OutputTolerance = { atol: number; rtol: number; scale: number };

/** Both groups by descending magnitude, the undefined ones last. */
export type Sensitivities = {
  /** The output's value y at the entry's time. */
  y: number;
  /** False: |y| is below the solver's tolerance, every value is unscaled. */
  scaled: boolean;
  parameters: Sensitivity[];
  initialValues: Sensitivity[];
};

/**
 * Whether y is above solver noise: |y| > max(atol, rtol scale). Known limits:
 * atol is in the output's units, so the threshold is too; and `scale` only
 * sees the recorded rows (start and the entry's time), not a peak in between,
 * so rtol scale can be too small.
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
): number | undefined {
  if (p === 0) return undefined;
  const value = resolved(y, tolerance) ? (gradient * p) / y : gradient * p;
  return Number.isFinite(value) ? value : undefined;
}

/** By descending magnitude, the undefined ones last (both stable). */
export function byMagnitude(sensitivities: Sensitivity[]): Sensitivity[] {
  const rank = ({ value }: Sensitivity) =>
    value === undefined ? -1 : Math.abs(value);
  return sensitivities.toSorted((a, b) => rank(b) - rank(a));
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
          // θ: what the sensitivities are taken over, not the NN weights
          wrt: [...parameters.keys(), ...initialValues.keys()],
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
        // a non-finite row (e.g. a derived output's 0/0 at the start) would
        // poison the threshold
        scale: Math.max(...ys.filter(Number.isFinite).map(Math.abs)),
      };
      const sensitivities = (inputs: Map<string, number>) => {
        const names = [...inputs.keys()];
        const slopes = adjointGradient(tree, gradient, names);
        return byMagnitude(
          names.map((name, i) => ({
            name,
            value: scaledSensitivity(
              slopes[i],
              inputs.get(name)!,
              y,
              tolerance,
            ),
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
