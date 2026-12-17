import { KineticModelBuilder } from "@computational-biology-aachen/mxlweb-core";
import {
  Add,
  Divide,
  Mul,
  Name,
  Num,
} from "@computational-biology-aachen/mxlweb-core/mathml";

/**
 * Turnover of an inducible protein: synthesis saturates with the inducer I,
 * degradation is first-order.
 *   dP/dt = k_syn·I / (K_ind + I) - k_deg·P
 * Without inducer P decays as e^(-k_deg·t), whatever k_syn is; the steady
 * state P* = (k_syn / k_deg)·I / (K_ind + I) fixes only their ratio.
 *
 * Variables: P
 * Parameters: inducer (the condition), k_syn, K_ind, k_deg
 */
export function initModel(): KineticModelBuilder {
  return new KineticModelBuilder()
    .addParameter("inducer", {
      value: 4,
      texName: "I",
      slider: { min: "0", max: "32", step: "0.5" },
    })
    .addParameter("k_syn", { value: 2, texName: "k_{syn}" })
    .addParameter("K_ind", { value: 2, texName: "K_{ind}" })
    .addParameter("k_deg", { value: 0.5, texName: "k_{deg}" })
    .addVariable("P", { value: 0, texName: "P", displayName: "Protein" })
    .addReaction("synthesis", {
      fn: new Divide([
        new Mul([new Name("k_syn"), new Name("inducer")]),
        new Add([new Name("K_ind"), new Name("inducer")]),
      ]),
      stoichiometry: [{ name: "P", value: new Num(1) }],
    })
    .addReaction("degradation", {
      fn: new Mul([new Name("k_deg"), new Name("P")]),
      stoichiometry: [{ name: "P", value: new Num(-1) }],
    });
}
