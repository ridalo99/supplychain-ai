import { CurrencyPipe, DatePipe, DecimalPipe, PercentPipe, registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { Component, LOCALE_ID, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { bootstrapApplication } from '@angular/platform-browser';
import { Api, AuditEntry, Batch, Day, Explanation, Proposal, Session, Status, Summary, SupplierComparison } from './api';
import { ForecastChart } from './forecast-chart';

registerLocaleData(localeDe);

@Component({
  selector: 'sc-workbench',
  imports: [CurrencyPipe, DatePipe, DecimalPipe, PercentPipe, FormsModule, ForecastChart],
  templateUrl: './workbench.html',
})
class Workbench {
  private readonly api = new Api();
  private selectedId = '';
  private importId = '';

  protected readonly session = signal<Session | null>(null);
  protected readonly entries = signal<Summary[]>([]);
  protected readonly search = signal('');
  protected readonly statusFilter = signal('');
  protected readonly statuses: Status[] = ['PROPOSED', 'APPROVED', 'SENT', 'FAILED', 'REJECTED'];
  protected readonly visibleEntries = computed(() => {
    const term = this.search().trim().toLowerCase();
    const status = this.statusFilter();
    return this.entries().filter(entry => (!status || entry.status === status)
      && (entry.sku.toLowerCase().includes(term) || entry.id.includes(term)));
  });
  protected readonly proposal = signal<Proposal | null>(null);
  protected readonly comparison = signal<SupplierComparison | null>(null);
  protected readonly comparisonError = signal('');
  protected readonly explanationLoading = signal(false);
  protected readonly explanation = signal<Explanation | null>(null);
  protected rejectionReason = '';
  protected readonly history = signal<Day[]>([]);
  protected readonly audit = signal<AuditEntry[]>([]);
  protected readonly batch = signal<Batch | null>(null);
  protected readonly filename = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly note = signal('');
  protected username = 'planner';
  protected password = '';
  protected readonly labels: Record<Status, string> = {
    PROPOSED: 'Vorgeschlagen', APPROVED: 'Freigegeben', SENT: 'Übertragen', FAILED: 'Zustellung fehlgeschlagen', REJECTED: 'Abgelehnt',
  };

  protected auditLabel(action: string): string {
    if (action.startsWith('FAILED:')) return 'Zustellung ohne Quittung beendet';
    if (action.startsWith('RETRY:')) return 'Automatischer Wiederholungsversuch';
    const labels: Record<string, string> = {
      APPROVED: 'Vom Einkauf freigegeben',
      RETRY_REQUESTED: 'Erneute Zustellung angefordert',
      REJECTED: 'Vom Einkauf abgelehnt',
      SENT: 'ERP-Quittung gespeichert',
    };
    return labels[action] ?? action;
  }

  protected login(): void {
    void this.run(async () => {
      try {
        this.session.set(await this.api.login(this.username, this.password));
        await this.list();
        if (this.selectedId) await this.details(this.selectedId);
      } finally {
        this.password = '';
      }
    });
  }

  protected logout(): void {
    this.api.logout();
    this.session.set(null);
    this.entries.set([]);
    this.search.set('');
    this.statusFilter.set('');
    this.proposal.set(null);
    this.comparison.set(null);
    this.comparisonError.set('');
    this.explanation.set(null);
    this.rejectionReason = '';
    this.audit.set([]);
    this.history.set([]);
    this.batch.set(null);
    this.filename.set('');
    this.error.set('');
    this.note.set('');
    this.password = '';
  }

  protected sample(filename = 'demo-absatz.json'): void {
    void this.run(async () => {
      const response = await fetch('/' + filename, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error('Demodaten konnten nicht geladen werden.');
      this.setBatch(await response.json(), filename);
    });
  }

  protected file(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    void this.run(async () => {
      this.batch.set(null);
      this.filename.set('');
      if (file.size > 200_000) throw new Error('Die Datei darf höchstens 200 KB groß sein.');
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error('Die Datei enthält kein gültiges JSON.');
      }
      this.setBatch(data, file.name);
    });
  }

  private setBatch(data: unknown, name: string): void {
    if (!data || typeof data !== 'object' || !('sku' in data) || typeof data.sku !== 'string'
        || !('days' in data) || !Array.isArray(data.days)) {
      throw new Error('Erwartet wird eine JSON-Datei mit sku und days.');
    }
    this.batch.set(data as Batch);
    this.filename.set(name);
    this.importId = crypto.randomUUID();
  }

  protected create(): void {
    const batch = this.batch();
    if (!batch) return;
    void this.run(async () => {
      const proposal = await this.api.plan(this.importId, batch);
      await this.details(proposal.id);
      await this.list();
      this.note.set('Absatzdaten importiert und Vorschlag berechnet.');
    });
  }

  protected open(id: string): void {
    void this.run(() => this.details(id));
  }

  protected refresh(): void {
    void this.run(async () => {
      await this.list();
      if (this.selectedId) await this.details(this.selectedId);
    });
  }

  protected approve(): void {
    const id = this.proposal()?.id;
    if (!id) return;
    void this.run(async () => {
      await this.api.approve(id);
      await this.details(id);
      await this.list();
      this.note.set('Freigabe erfasst. Der Versandstatus lässt sich aktualisieren.');
    });
  }

  protected reject(): void {
    const id = this.proposal()?.id;
    const reason = this.rejectionReason.trim();
    if (!id || !reason) return;
    void this.run(async () => {
      await this.api.reject(id, reason);
      this.rejectionReason = '';
      await this.details(id);
      await this.list();
      this.note.set('Ablehnung und Begründung wurden gespeichert.');
    });
  }

  protected explain(): void {
    const id = this.proposal()?.id;
    if (!id) return;
    void this.run(async () => {
      this.explanationLoading.set(true);
      this.explanation.set(null);
      try {
        this.explanation.set(await this.api.explain(id));
      } finally {
        this.explanationLoading.set(false);
      }
    });
  }

  protected retry(): void {
    const id = this.proposal()?.id;
    if (!id) return;
    void this.run(async () => {
      await this.api.retry(id);
      await this.details(id);
      await this.list();
      this.note.set('Erneute Zustellung mit derselben Bestell-ID eingeplant.');
    });
  }

  private async list(): Promise<void> {
    this.entries.set(await this.api.recent());
  }

  private async details(id: string): Promise<void> {
    const [proposal, audit, history] = await Promise.all([
      this.api.read(id), this.api.audit(id), this.api.history(id),
    ]);
    if (this.selectedId !== id) {
      this.explanation.set(null);
      this.rejectionReason = '';
    }
    this.selectedId = id;
    this.proposal.set(proposal);
    this.audit.set(audit);
    this.history.set(history);
    this.comparison.set(null);
    this.comparisonError.set('');
    if (proposal.quantity > 0) {
      try {
        const comparison = await this.api.suppliers(id);
        this.comparison.set(comparison.offers.length ? comparison : null);
      } catch {
        this.comparisonError.set('Die Angebote konnten nicht geladen werden. Versuche es mit „Aktualisieren“ erneut.');
      }
    }
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.note.set('');
    this.error.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Ein unerwarteter Fehler ist aufgetreten.');
    } finally {
      this.busy.set(false);
    }
  }
}

bootstrapApplication(Workbench, { providers: [{ provide: LOCALE_ID, useValue: 'de-DE' }] })
  .catch(console.error);
