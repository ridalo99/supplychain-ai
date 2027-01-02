"""Reproducible, synthetic rolling-origin benchmark of the production forecaster.

Run from the forecast directory: python benchmark.py
The benchmark intentionally has no external data, network calls or API keys.
"""
from __future__ import annotations

import argparse
import json
from collections import Counter
from datetime import date, timedelta
from random import Random

from app import Day, ForecastRequest, forecast

START = date(2025, 1, 1)
CUTOFF_LENGTHS = (56, 70, 84, 98)
HOLDOUT = 7


def scenarios() -> dict[str, list[int]]:
    """Construct independent deterministic series (including a difficult regime shift)."""
    rng = Random(20250101)
    length = max(CUTOFF_LENGTHS)
    weekday = (0, 3, 5, 9, 15, 21, 8)
    return {
        "constant": [20] * length,
        "weekly seasonality": [40 + weekday[i % 7] for i in range(length)],
        "trend + weekly seasonality": [20 + i + weekday[i % 7] for i in range(length)],
        "noisy trend + seasonality": [
            max(0, 25 + i // 2 + weekday[i % 7] + rng.randint(-7, 7))
            for i in range(length)
        ],
        "abrupt demand change": [
            25 + weekday[i % 7] + (30 if i >= 65 else 0)
            for i in range(length)
        ],
        "intermittent demand": [0 if i % 7 != 2 else 35 + (i // 7 % 3) * 5 for i in range(length)],
        "zero demand": [0] * length,
    }


def run_benchmark() -> list[dict]:
    results = []
    for name, values in scenarios().items():
        selected_models: Counter = Counter()
        outcomes: Counter = Counter()
        selected_error = baseline_error = 0.0
        actual_volume = 0
        for length in CUTOFF_LENGTHS:
            history = [
                Day(date=START + timedelta(days=index), units=units)
                for index, units in enumerate(values[:length])
            ]
            result = forecast(ForecastRequest(days=history, horizon=HOLDOUT))
            evaluation = result.evaluation
            selected_models[result.model] += 1
            if abs(evaluation.selected.mae - evaluation.baseline.mae) < 1e-9:
                outcomes["ties"] += 1
            elif evaluation.selected.mae < evaluation.baseline.mae:
                outcomes["wins"] += 1
            else:
                outcomes["losses"] += 1
            selected_error += evaluation.selected.mae * HOLDOUT
            baseline_error += evaluation.baseline.mae * HOLDOUT
            actual_volume += sum(values[length - HOLDOUT:length])
        points = len(CUTOFF_LENGTHS) * HOLDOUT
        results.append({
            "scenario": name,
            "folds": len(CUTOFF_LENGTHS),
            "holdout_points": points,
            "selected_mae": selected_error / points,
            "baseline_mae": baseline_error / points,
            "selected_wape": selected_error / actual_volume if actual_volume else None,
            "baseline_wape": baseline_error / actual_volume if actual_volume else None,
            "trend_selections": selected_models["trend-weekdays-v1"],
            "baseline_selections": selected_models["seasonal-naive-v1"],
            "wins": outcomes["wins"],
            "ties": outcomes["ties"],
            "losses": outcomes["losses"],
        })
    return results


def markdown(results: list[dict]) -> str:
    def pct(number: float | None) -> str:
        return "n/a" if number is None else f"{100 * number:.2f}%"

    header = (
        "| Synthetic demand pattern | Selected MAE | Baseline MAE | Selected WAPE | "
        "Baseline WAPE | Trend / baseline selections | Wins / ties / losses |"
    )
    lines = [header, "|---|---:|---:|---:|---:|---:|---:|"]
    for row in results:
        lines.append(
            f"| {row['scenario']} | {row['selected_mae']:.3f} | {row['baseline_mae']:.3f} | "
            f"{pct(row['selected_wape'])} | {pct(row['baseline_wape'])} | "
            f"{row['trend_selections']} / {row['baseline_selections']} | "
            f"{row['wins']} / {row['ties']} / {row['losses']} |"
        )
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--format", choices=("markdown", "json"), default="markdown")
    args = parser.parse_args()
    rows = run_benchmark()
    print(json.dumps(rows, indent=2, allow_nan=False) if args.format == "json" else markdown(rows))
