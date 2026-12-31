import { Component, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, PolicyAnswer, PolicySource } from './api';

@Component({
  selector: 'sc-policy-search',
  imports: [FormsModule],
  templateUrl: './policy-search.html',
})
export class PolicySearch {
  readonly api = input.required<Api>();
  protected question = '';
  protected readonly answer = signal<PolicyAnswer | null>(null);
  protected readonly openSource = signal<PolicySource | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected ask(example?: string): void {
    if (this.busy()) return;
    if (example) this.question = example;
    const question = this.question.trim();
    if (!question) return;
    this.answer.set(null);
    this.openSource.set(null);
    void this.run(async () => this.answer.set(await this.api().askPolicy(question)));
  }

  protected read(source: PolicySource): void {
    if (this.busy()) return;
    void this.run(async () => this.openSource.set(await this.api().policySource(source)));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Die Richtlinien konnten nicht geladen werden.');
    } finally {
      this.busy.set(false);
    }
  }
}
