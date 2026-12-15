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
import { snapshotOf, type SensitivityEntry } from "./analyses";
import type { Job } from "./analysisRunner";

/** `runValidation`'s default tolerances (rtol = atol), which the other analyses run at. */
const TOLERANCE = 1e-8;

/** One scaled sensitivity; `undefined` where ∂ln y/∂ln p isn't defined. */
export type Sensitivity = { name: string; value: number | undefined };

/** Both groups by descending magnitude, the undefined ones last. */
export type Sensitivities = {
  /** The output's value y at the entry's time. */
  y: number;
  parameters: Sensitivity[];
  initialValues: Sensitivity[];
};

/** ∂ln y/∂ln p = (∂y/∂p) p / y, undefined at y = 0 or p = 0. */
export function scaledSensitivity(
  gradient: number,
  p: number,
  y: number,
): number | undefined {
  if (y === 0 || p === 0) return undefined;
  const value = (gradient * p) / y;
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
  const snapshot = snapshotOf(model);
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
      // the last row is the state at `time` (the run also records its start)
      const { varNames, parNames, derivedNames, derived } =
        tree.order[0].structure;
      const x = result.x.slice(-varNames.length);
      const p = result.p.slice(-parNames.length);
      const row = [...x, ...derived(time, x, p)];
      const y = row[[...varNames, ...derivedNames].indexOf(output)];
      if (!Number.isFinite(y)) {
        throw new Error(`"${output}" is ${y} at t = ${time}`);
      }
      const scaled = (inputs: Map<string, number>) => {
        const names = [...inputs.keys()];
        const slopes = adjointGradient(tree, gradient, names);
        return byMagnitude(
          names.map((name, i) => ({
            name,
            value: scaledSensitivity(slopes[i], inputs.get(name)!, y),
          })),
        );
      };
      return {
        y,
        parameters: scaled(parameters),
        initialValues: scaled(initialValues),
      };
    },
  };
}
