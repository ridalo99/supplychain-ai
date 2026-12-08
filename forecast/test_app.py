from datetime import date, timedelta

from fastapi.testclient import TestClient
from pytest import approx

from app import app

client = TestClient(app)


def series(values):
    return [{"date": (date(2025, 1, 1) + timedelta(days=index)).isoformat(), "units": value}
            for index, value in enumerate(values)]


def test_trend_beats_baseline_on_future_holdout():
    result = client.post("/forecast", json={"days": series(list(range(28))), "horizon": 7})
    assert result.status_code == 200
    forecast = result.json()
    daily = forecast.pop("daily")
    evaluation = forecast.pop("evaluation")
    assert [evaluation[field] for field in ("selectionStart", "selectionEnd", "testStart", "testEnd")] == [
        "2025-01-15", "2025-01-21", "2025-01-22", "2025-01-28"
    ]
    assert evaluation["selected"] == {"mae": 0.0, "wape": 0.0}
    assert evaluation["baseline"] == {"mae": 7.0, "wape": approx(7 / 24)}
    assert [row["date"] for row in daily] == [
        (date(2025, 1, 29) + timedelta(days=index)).isoformat() for index in range(7)
    ]
    assert [row["units"] for row in daily] == list(range(28, 35))
    assert forecast == {"cutoff": "2025-01-28", "model": "trend-weekdays-v1",
                             "demand": 217.0, "candidateMae": 0.0, "baselineMae": 7.0}


def test_tie_selects_baseline():
    response = client.post("/forecast", json={"days": series([20] * 28), "horizon": 5})
    assert response.status_code == 200
    assert response.json()["model"] == "seasonal-naive-v1"
    assert response.json()["demand"] == 100


def test_duplicate_day_rejected():
    rows = series([20] * 28)
    rows[-1]["date"] = rows[-2]["date"]
    assert client.post("/forecast", json={"days": rows, "horizon": 5}).status_code == 422


def test_independent_test_values_do_not_change_model_selection():
    original = client.post("/forecast", json={"days": series(list(range(28))), "horizon": 7}).json()
    shifted = client.post("/forecast", json={"days": series(list(range(21)) + [100] * 7), "horizon": 7}).json()
    for field in ("model", "candidateMae", "baselineMae"):
        assert shifted[field] == original[field]
    assert shifted["evaluation"]["selected"]["mae"] > original["evaluation"]["selected"]["mae"]


def test_zero_actual_volume_has_undefined_wape():
    response = client.post("/forecast", json={"days": series([20] * 21 + [0] * 7), "horizon": 7})
    assert response.status_code == 200
    assert response.json()["evaluation"]["selected"] == {"mae": 20.0, "wape": None}
