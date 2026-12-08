import { DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { Day, ForecastEvaluation, InventoryPosition } from './api';

@Component({
  selector: 'sc-forecast-chart',
  imports: [DecimalPipe],
  templateUrl: './forecast-chart.html',
  styleUrl: './forecast-chart.css',
})
export class ForecastChart {
  readonly history = input.required<Day[]>();
  readonly future = input.required<Day[]>();
  readonly demand = input.required<number>();
  readonly stock = input.required<number>();
  readonly evaluation = input<ForecastEvaluation>();
  readonly position = input<InventoryPosition | null>(null);
  readonly quantity = input.required<number>();

  protected readonly roundedDemand = computed(() => Math.ceil(this.demand()));
  protected readonly bars = computed(() => {
    const history = this.history();
    const future = this.future();
    const evaluation = this.evaluation();
    const scale = Math.max(1, ...history.map(day => day.units), ...future.map(day => day.units));
    return [
      ...history.map((day, index) => ({
        ...day, kind: this.period(day.date, index, history.length, evaluation),
      })),
      ...future.map(day => ({ ...day, kind: 'forecast' })),
    ].map(day => ({ ...day, height: 100 * day.units / scale }));
  });

  private period(date: string, index: number, length: number, evaluation?: ForecastEvaluation): string {
    if (!evaluation) return index >= length - 7 ? 'holdout' : 'history';
    if (date >= evaluation.testStart && date <= evaluation.testEnd) return 'holdout';
    if (date >= evaluation.selectionStart && date <= evaluation.selectionEnd) return 'selection';
    return 'history';
  }

  protected readonly labels: Record<string, string> = {
    history: 'Absatz', selection: 'Modellauswahl', holdout: 'Testzeitraum', forecast: 'Prognose',
  };
}
