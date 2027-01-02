import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, input, output, signal, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, AssistantAnswer, ChatTurn } from './api';

@Component({
  selector: 'sc-proposal-questions',
  imports: [FormsModule, DatePipe, CurrencyPipe],
  templateUrl: './proposal-questions.html',
})
export class ProposalQuestions {
  readonly api = input.required<Api>();
  readonly orderId = input.required<string>();
  readonly nemotronAvailable = input(false);
  protected cloud = false;
  readonly approvedFood = input(false);
  readonly food = input(false);
  readonly received = input(false);
  readonly scenarioAvailable = input(false);
  readonly receiptHref = input('');
  readonly forecastHref = input('');
  readonly openDirectory = output<MouseEvent>();
  readonly openSection = output<{ event: MouseEvent; target: 'receiving' | 'forecast' }>();
  protected question = '';
  protected readonly history = signal<ChatTurn[]>([]);
  protected readonly reviewMode = signal(false);
  private generation = 0;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['orderId']) this.reset();
  }

  protected reset(): void {
    this.generation++;
    this.cloud = false;
    this.history.set([]);
    this.reviewMode.set(false);
    this.answer.set(null);
    this.question = '';
    this.error.set('');
    this.busy.set(false);
    this.delayDays = 3;
  }

  protected delayDays: number | null = 3;
  protected readonly answer = signal<AssistantAnswer | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected ask(example?: string): void {
    if (this.busy()) return;
    if (example) this.question = example;
    const question = this.question.trim();
    if (!question) return;
    this.request(question, undefined, !example && this.reviewMode());
  }

  protected review(): void {
    if (this.busy()) return;
    this.question = this.question.trim() || 'Wie passen Bestellbedarf und Lieferantenangebote zusammen?';
    this.request(this.question, undefined, true);
  }

  protected validDelay(): boolean {
    const days = this.delayDays;
    return days !== null && Number.isInteger(days) && days >= 0 && days <= 28;
  }

  protected simulate(): void {
    if (this.busy() || !this.scenarioAvailable() || !this.validDelay()) return;
    this.request('Was passiert mit dem Bedarf bei einem Lieferverzug?', this.delayDays ?? undefined);
  }

  private request(question: string, delayDays?: number, review = false): void {
    const id = this.orderId();
    const generation = this.generation;
    const history = this.history().slice(-3).map(turn => ({
      question: turn.question, answer: turn.answer.slice(0, 500)
    }));
    this.busy.set(true);
    this.answer.set(null);
    this.error.set('');
    const call = this.food() ? this.api().askCafe(id, question, history, this.cloud)
      : this.api().askAboutProposal(id, question, delayDays, review, history, this.cloud);
    void call.then(result => {
      if (this.orderId() !== id || generation !== this.generation) return;
      this.answer.set(result);
      this.reviewMode.set(review && result.tool !== 'supplier_help');
      const label = delayDays == null ? question : 'Lieferverzug von ' + delayDays + ' Tagen simulieren';
      const answer = result.tool === 'search_policies' ? 'Richtliniensuche' : result.analysis || result.message;
      this.history.update(turns => [...turns.slice(-9), { question: label, answer }]);
      this.question = '';
    }).catch(error => {
      if (this.orderId() === id && generation === this.generation) this.error.set(error instanceof Error ? error.message : 'Die Frage konnte nicht beantwortet werden.');
    }).finally(() => { if (generation === this.generation) this.busy.set(false); });
  }
}
