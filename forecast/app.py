from datetime import date, timedelta
from statistics import mean
from typing import Annotated

from fastapi import FastAPI
from pydantic import BaseModel, Field, model_validator


class Day(BaseModel):
    date: date
    units: Annotated[int, Field(strict=True, ge=0, le=100_000)]


class ForecastRequest(BaseModel):
    days: Annotated[list[Day], Field(min_length=28, max_length=366)]
    horizon: Annotated[int, Field(strict=True, ge=1, le=28)]

    @model_validator(mode="after")
    def consecutive(self):
        if any((second.date - first.date).days != 1
               for first, second in zip(self.days, self.days[1:])):
            raise ValueError("Days must be consecutive and ordered")
        return self


class ForecastDay(BaseModel):
    date: date
    units: float


class Accuracy(BaseModel):
    mae: float
    wape: float | None


class Evaluation(BaseModel):
    selectionStart: date
    selectionEnd: date
    testStart: date
    testEnd: date
    selected: Accuracy
    baseline: Accuracy


class Forecast(BaseModel):
    cutoff: date
    model: str
    demand: float
    candidateMae: float
    baselineMae: float
    daily: list[ForecastDay]
    evaluation: Evaluation


def seasonal_naive(values: list[int], horizon: int) -> list[float]:
    return [values[-7 + index % 7] for index in range(horizon)]


def trend_with_weekdays(values: list[int], horizon: int) -> list[float]:
    center = (len(values) - 1) / 2
    average = mean(values)
    slope = (sum((index - center) * (value - average) for index, value in enumerate(values))
             / sum((index - center) ** 2 for index in range(len(values))))
    residuals = [value - (average + slope * (index - center)) for index, value in enumerate(values)]
    weekday_effects = [mean(residuals[offset::7]) for offset in range(7)]
    return [max(0.0, average + slope * (index - center) + weekday_effects[index % 7])
            for index in range(len(values), len(values) + horizon)]


def mae(expected: list[int], predicted: list[float]) -> float:
    return mean(abs(actual - prediction) for actual, prediction in zip(expected, predicted, strict=True))


def accuracy(expected: list[int], predicted: list[float]) -> Accuracy:
    mean_error = mae(expected, predicted)
    actual_volume = sum(expected)
    # A week without sales has a valid MAE but no meaningful relative error.
    return Accuracy(mae=mean_error, wape=mean_error * len(expected) / actual_volume if actual_volume else None)


app = FastAPI(title="SupplyChain Forecast", version="0.2.0")


@app.post("/forecast")
def forecast(request: ForecastRequest) -> Forecast:
    values = [day.units for day in request.days]
    first_train, selection = values[:-14], values[-14:-7]
    baseline = mae(selection, seasonal_naive(first_train, 7))
    candidate = mae(selection, trend_with_weekdays(first_train, 7))
    if candidate < baseline:
        model, predict = "trend-weekdays-v1", trend_with_weekdays
    else:
        model, predict = "seasonal-naive-v1", seasonal_naive
    test_train, test_actual = values[:-7], values[-7:]
    evaluation = Evaluation(
        selectionStart=request.days[-14].date, selectionEnd=request.days[-8].date,
        testStart=request.days[-7].date, testEnd=request.days[-1].date,
        selected=accuracy(test_actual, predict(test_train, 7)),
        baseline=accuracy(test_actual, seasonal_naive(test_train, 7)),
    )
    cutoff = request.days[-1].date
    prediction = predict(values, request.horizon)
    daily = [ForecastDay(date=cutoff + timedelta(days=offset), units=round(units, 6))
             for offset, units in enumerate(prediction, start=1)]
    return Forecast(cutoff=cutoff, model=model, demand=round(sum(prediction), 6),
                    candidateMae=candidate, baselineMae=baseline, daily=daily, evaluation=evaluation)
