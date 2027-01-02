from benchmark import run_benchmark


def test_reproducible_benchmark_and_expected_edge_cases():
    rows = run_benchmark()
    assert rows == run_benchmark()
    results = {row["scenario"]: row for row in rows}
    assert len(results) == 7
    for row in rows:
        assert row["holdout_points"] == 28
        assert row["wins"] + row["ties"] + row["losses"] == row["folds"] == 4
        assert row["trend_selections"] + row["baseline_selections"] == row["folds"]
    zero = results["zero demand"]
    assert zero["selected_mae"] == zero["baseline_mae"] == 0
    assert zero["selected_wape"] is None
    assert zero["baseline_wape"] is None
    trend = results["trend + weekly seasonality"]
    assert 0 <= trend["selected_mae"] < trend["baseline_mae"]
    assert trend["wins"] == 4
