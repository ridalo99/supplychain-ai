import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, AssistantAnswer } from './api';

@Component({
  selector: 'sc-proposal-questions',
  imports: [FormsModule, DatePipe, CurrencyPipe],
  templateUrl: './proposal-questions.html',
})
export class ProposalQuestions {
  readonly api = input.required<Api>();
  readonly orderId = input.required<string>();
  readonly received = input.required<boolean>();
  readonly scenarioAvailable = input.required<boolean>();
  readonly receiptHref = input.required<string>();
  readonly forecastHref = input.required<string>();
  readonly openSection = output<{ event: MouseEvent; target: 'receiving' | 'forecast' }>();
  protected question = '';
  protected delayDays: number | null = 3;
  protected readonly answer = signal<AssistantAnswer | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected ask(example?: string): void {
    if (this.busy()) return;
    if (example) this.question = example;
    const question = this.question.trim();
    if (!question) return;
    this.request(question);
  }

  protected validDelay(): boolean {
    const days = this.delayDays;
    return days !== null && Number.isInteger(days) && days >= 0 && days <= 28;
  }

  protected simulate(): void {
    if (this.busy() || !this.scenarioAvailable() || !this.validDelay()) return;
    this.request('Was passiert mit dem Bedarf bei einem Lieferverzug?', this.delayDays ?? undefined);
  }

  private request(question: string, delayDays?: number): void {
    const id = this.orderId();
    this.busy.set(true);
    this.answer.set(null);
    this.error.set('');
    void this.api().askAboutProposal(id, question, delayDays).then(result => {
      if (this.orderId() === id) this.answer.set(result);
    }).catch(error => {
      if (this.orderId() === id) this.error.set(error instanceof Error ? error.message : 'Die Frage konnte nicht beantwortet werden.');
    }).finally(() => this.busy.set(false));
  }
}
