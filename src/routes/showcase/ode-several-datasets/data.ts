import type { FitDataset } from "@computational-biology-aachen/mxlweb-core/fit";

const P = [{ column: "P", key: "P", kind: "state" as const }];

/**
 * Synthetic data from k_syn = 6, k_deg = 0.15 (the model starts at 2 / 0.5)
 * plus 4% multiplicative noise: the protein's decay once its inducer is
 * removed, and its steady state at eight inducer levels.
 */
export const datasets: FitDataset[] = [
  {
    id: "washout",
    name: "Washout",
    kind: "timeCourse",
    csv: {
      headers: ["time", "P"],
      columns: {
        time: [0, 2, 4, 6, 9, 12, 16, 20, 25, 30],
        P: [
          33.41, 26.4, 20.39, 14.52, 9.392, 5.581, 3.232, 1.763, 0.8795, 0.4026,
        ],
      },
      rowCount: 10,
    },
    timeColumn: "time",
    targets: P,
    parameters: { inducer: 0 },
    initial: { P: 36 },
  },
  {
    id: "dose",
    name: "Dose response",
    kind: "steadyState",
    csv: {
      headers: ["inducer", "P"],
      columns: {
        inducer: [0.25, 0.5, 1, 2, 4, 8, 16, 32],
        P: [4.441, 7.756, 12.87, 19.99, 28.13, 29.46, 31.39, 40.79],
      },
      rowCount: 8,
    },
    targets: P,
    conditionColumns: [{ column: "inducer", parameter: "inducer" }],
  },
];
