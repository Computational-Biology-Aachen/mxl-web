"""MxlPy reference runs for tests/mxlpyReference.test.ts.

Simulates the same time course, PAM protocol and parameter scan with MxlPy on two
models of mxl-models the site also has, at rtol = atol = 1e-10. Needs an environment
with `mxlpy[native]` and `mxlmodels`:

    python tests/fixtures/make_mxlpy_reference.py
"""

import json
from functools import partial
from itertools import pairwise
from pathlib import Path

import numpy as np
from mxlmodels import get_ebenhoeh2014, get_lotka_volterra_v2
from mxlpy import Simulator
from mxlpy.integrators import Native

TOL = 1e-10

CASES = {
    "ebenhoeh2014": {
        "get_model": get_ebenhoeh2014,
        "method": "radau5",
        "time_course": {"tEnd": 200.0, "nTimePoints": 41},
        "pam": {
            "ppfdKey": "PPFD",
            "steps": [(0, 2), (5000, 0.8), (100, 30), (5000, 0.8), (100, 15)],
            "nTimePoints": 11,
        },
        "scan": {
            "parameter": "PPFD",
            "values": [50.0, 237.5, 425.0, 612.5, 800.0],
            "tEnd": 10_000.0,
        },
    },
    "lotka-volterra": {
        "get_model": get_lotka_volterra_v2,
        "method": "lsoda",
        "time_course": {"tEnd": 100.0, "nTimePoints": 41},
        "pam": {
            "ppfdKey": "Alpha",
            "steps": [(0.1, 20), (0.5, 5), (0.1, 20), (0.5, 5)],
            "nTimePoints": 11,
        },
        "scan": {
            "parameter": "Alpha",
            "values": [0.1, 0.2, 0.3, 0.4, 0.5],
            "tEnd": 50.0,
        },
    },
}

# RADAU5 solves at 0.1 * rtol^(2/3), so it is given the rtol that makes it TOL, as
# mxlweb-core's `radau5Tolerances` does
INTEGRATORS = {
    "radau5": partial(
        Native, method="Radau", rtol=(10 * TOL) ** 1.5, atol=(10 * TOL) ** 1.5
    ),
    "lsoda": partial(Native, method="LSODA", rtol=TOL, atol=TOL),
}


def columns(sim: Simulator) -> dict[str, list[float]]:
    """Time, variables, derived values and fluxes of a finished simulation."""
    args = (
        sim.get_result()
        .unwrap_or_err()
        .get_args(
            include_derived_parameters=True,
            include_surrogate_variables=True,
            include_readouts=True,
        )
    )
    return {
        "time": args.index.to_list(),
        **{name: args[name].to_list() for name in sorted(args.columns)},
    }


def run_case(case: dict) -> dict:
    """Run one model's three analyses."""

    def simulator() -> Simulator:
        return Simulator(case["get_model"](), integrator=INTEGRATORS[case["method"]])

    tc, pam, scan = case["time_course"], case["pam"], case["scan"]
    time_course = simulator().simulate_time_course(
        np.linspace(0, tc["tEnd"], tc["nTimePoints"])
    )

    protocol = simulator()
    ends = np.cumsum([0.0, *(duration for _, duration in pam["steps"])])
    for (light, _), (start, end) in zip(pam["steps"], pairwise(ends), strict=True):
        protocol.update_parameter(pam["ppfdKey"], light)
        grid = np.linspace(start, end, pam["nTimePoints"])
        protocol.simulate_time_course(grid if start == 0 else grid[1:])

    points = []
    for value in scan["values"]:
        point = simulator()
        point.update_parameter(scan["parameter"], value)
        points.append(columns(point.simulate_time_course([0.0, scan["tEnd"]])))

    return {
        "method": case["method"],
        "timeCourse": {**tc, "columns": columns(time_course)},
        "pam": {**pam, "columns": columns(protocol)},
        "scan": {
            **scan,
            "columns": {
                name: [p[name][-1] for p in points]
                for name in points[0]
                if name != "time"
            },
        },
    }


if __name__ == "__main__":
    out = Path(__file__).parent / "mxlpyReference.json"
    reference = {name: run_case(case) for name, case in CASES.items()}
    out.write_text(json.dumps(reference) + "\n")
