import { SupplierDirectory } from './supplier-directory';
import { CafeInbox } from './cafe-inbox';
import { PosPreview } from './pos-preview';
import { CurrencyPipe, DatePipe, DecimalPipe, PercentPipe, registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { Component, LOCALE_ID, computed, effect, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { bootstrapApplication } from '@angular/platform-browser';
import { Api, CafeReview, AuditEntry, Batch, Day, Explanation, PolicySource, Proposal, Queue, Session, Status, SupplierComparison, WorklistResult } from './api';
import { ForecastChart } from './forecast-chart';
import { PolicySearch } from './policy-search';
import { Receiving } from './receiving';
import { ProposalQuestions } from './proposal-questions';
import { Inventory } from './inventory';

registerLocaleData(localeDe);

type Page = 'partner' | 'vorgaenge' | 'import' | 'wissen' | 'vorgang' | 'lager';
type Section = 'uebersicht' | 'prognose' | 'lieferanten' | 'audit';
type Destination = { page: Exclude<Page, 'vorgang' | 'lager'> } | { page: 'lager'; sku?: string }
  | { page: 'vorgang'; id: string; section: Section; receipt?: boolean };
type SavedView = { name: string; queue: Queue; search: string; status: Status | '' };
const QUEUE_LABELS: Record<Queue, string> = {
  all: 'Alle Vorgänge', approval: 'Freigabe nötig', delivery: 'Zustellung prüfen', receiving: 'Wareneingänge offen',
};

@Component({
  selector: 'sc-workbench',
  imports: [SupplierDirectory, CafeInbox, PosPreview, CurrencyPipe, DatePipe, DecimalPipe, PercentPipe, FormsModule, ForecastChart, PolicySearch, Receiving, ProposalQuestions, Inventory],
  templateUrl: './workbench.html',
  host: {
    '(window:popstate)': 'restoreLocation()',
    '(document:visibilitychange)': 'refreshWorklistWhenVisible()',
  },
})
class Workbench {
  protected readonly api = new Api();
  protected readonly destination = signal(this.readLocation());
  private readonly deliveryRestart = signal(0);
  private importId = '';

  protected readonly guide = signal(new URLSearchParams(location.search).get('demo') === '1');
  protected readonly page = computed(() => this.destination().page);
  protected readonly inventorySku = computed(() => {
    const destination = this.destination();
    return destination.page === 'lager' ? destination.sku : undefined;
  });
  protected readonly section = computed(() => {
    const destination = this.destination();
    return destination.page === 'vorgang' ? destination.section : 'uebersicht';
  });
  protected readonly sections: { id: Section; label: string }[] = [
    { id: 'uebersicht', label: 'Übersicht' },
    { id: 'prognose', label: 'Prognose' },
    { id: 'lieferanten', label: 'Lieferanten' },
    { id: 'audit', label: 'Audit' },
  ];
  protected readonly session = signal<Session | null>(null);
  protected readonly worklist = signal<WorklistResult | null>(null);
  protected readonly listLoading = signal(true);
  protected readonly listError = signal('');
  protected readonly search = signal('');
  protected readonly statusFilter = signal<Status | ''>('');
  protected readonly queue = signal<Queue>('all');
  protected readonly resultPage = signal(1);
  private readonly listRevision = signal(0);
  protected readonly savedViews = signal<SavedView[]>([]);
  protected viewName = '';
  protected readonly approvedCafe = signal<CafeReview[]>([]);
  protected readonly cafeDeliveries = computed(() => this.approvedCafe().filter(r =>
    (r.id + ' ' + r.payload.location + ' ' + (r.payload.location === 'Sued' ? 'Süd' : '') + ' ' + r.payload.day)
      .toLowerCase().includes(this.search().trim().toLowerCase())));
  protected readonly queues = computed(() => (Object.keys(QUEUE_LABELS) as Queue[])
    .filter(key => this.canUseQueue(key)).map(key => ({
      key, label: QUEUE_LABELS[key], count: (this.worklist()?.counts[key] ?? 0) + (key === 'delivery' ? this.approvedCafe().length : 0),
    })));
  protected readonly statuses: Status[] = ['PROPOSED', 'APPROVED', 'SENT', 'FAILED', 'REJECTED'];
  protected readonly emptyCases = computed(() => {
    if (this.search().trim() || (this.queue() === 'all' && this.statusFilter())) return 'Keine passenden Vorgänge.';
    if (this.queue() === 'approval') return 'Kein Vorschlag wartet auf Freigabe.';
    if (this.queue() === 'delivery') return 'Noch keine freigegebenen Industrie-Bestellungen.';
    if (this.queue() === 'receiving') return 'Alle bestätigten Bestellungen sind vollständig eingegangen.';
    return 'Noch keine Vorschläge vorhanden.';
  });
  protected readonly proposal = signal<Proposal | null>(null);
  protected readonly currentProposal = computed(() => {
    const destination = this.destination();
    const order = this.proposal();
    return destination.page === 'vorgang' && order?.id === destination.id ? order : null;
  });
  protected readonly proposalLink = computed(() => this.detailLink(this.proposal()?.id ?? '', 'uebersicht'));
  protected readonly guideStep = computed(() => {
    const order = this.proposal();
    if (!order) return this.batch() ? 2 : 1;
    return order.status === 'PROPOSED' ? 3 : 4;
  });
  protected readonly deliveryPaused = signal(false);
  private readonly pendingDeliveryId = computed(() => {
    const order = this.proposal();
    return this.session() && order?.status === 'APPROVED' ? order.id : null;
  });
  protected readonly comparison = signal<SupplierComparison | null>(null);
  protected readonly comparisonError = signal('');
  protected readonly decisionOffers = computed(() => {
    const comparison = this.comparison();
    if (!comparison) return null;
    return {
      currency: comparison.currency,
      planned: comparison.offers.find(offer => offer.supplier === comparison.plannedSupplier),
      // The ERP sorts timely offers first, then by net total.
      bestTimely: comparison.offers.find(offer => offer.withinHorizon),
    };
  });
  protected readonly explanationLoading = signal(false);
  protected readonly scenarioOpen = signal(false);
  protected readonly explanation = signal<Explanation | null>(null);
  protected readonly decisionPolicy = signal<PolicySource | null>(null);
  protected readonly decisionPolicyUnavailable = signal(false);
  protected rejectionReason = '';
  protected readonly history = signal<Day[]>([]);
  protected readonly audit = signal<AuditEntry[]>([]);
  protected readonly batch = signal<Batch | null>(null);
  protected readonly filename = signal('');
  protected readonly importPeriod = computed(() => {
    const days = this.batch()?.days ?? [];
    const first = days[0]?.date;
    const last = days.at(-1)?.date;
    const isoDate = /^\d{4}-\d{2}-\d{2}$/;
    return isoDate.test(first ?? '') && isoDate.test(last ?? '') ? { first, last } : null;
  });
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly note = signal('');
  protected username = this.guide() && this.page() === 'vorgang' ? 'approver' : 'planner';
  protected password = '';
  protected readonly labels: Record<Status, string> = {
    PROPOSED: 'Vorgeschlagen', APPROVED: 'Freigegeben', SENT: 'Übertragen', FAILED: 'Zustellung fehlgeschlagen', REJECTED: 'Abgelehnt',
  };

  constructor() {
    effect(onCleanup => {
      if (!this.session() || this.page() !== 'vorgaenge') return;
      const queue = this.queue();
      const term = this.search();
      const status = this.statusFilter();
      const page = this.resultPage();
      this.listRevision();
      this.listLoading.set(true);
      this.listError.set('');
      let active = true;
      let refresh: ReturnType<typeof setTimeout> | undefined;
      const timer = setTimeout(async () => {
        try {
          const result = await this.api.worklist(queue, term, status, page);
          if (active) {
            this.worklist.set(result);
            if (queue === 'delivery' && result.items.some(item => item.status === 'APPROVED')) {
              refresh = setTimeout(() => this.invalidateWorklist(), 5000);
            }
          }
        } catch {
          if (active) this.listError.set('Die Vorgangsliste konnte nicht geladen werden. Wähle „Aktualisieren“.');
        } finally {
          if (active) this.listLoading.set(false);
        }
      }, 180);
      onCleanup(() => {
        active = false;
        clearTimeout(timer);
        clearTimeout(refresh);
      });
    });
    effect(onCleanup => {
      const id = this.pendingDeliveryId();
      this.deliveryRestart();
      if (!id) return;
      this.deliveryPaused.set(false);
      const deadline = Date.now() + 100_000;
      let active = true;
      let timer: ReturnType<typeof setTimeout>;
      const poll = async () => {
        if (Date.now() >= deadline) {
          this.deliveryPaused.set(true);
          return;
        }
        if (!this.busy()) {
          try {
            const order = await this.api.read(id);
            if (order.status !== 'APPROVED' && active && !this.busy() && this.pendingDeliveryId() === id) {
              const audit = await this.api.audit(id);
              if (active && !this.busy() && this.pendingDeliveryId() === id) {
                this.audit.set(audit);
                this.invalidateWorklist();
                this.proposal.set(order);
              }
            }
          } catch {
            // Keep the durable status and try again after a temporary network outage.
          }
        }
        if (active && this.pendingDeliveryId() === id) timer = setTimeout(poll, 1200);
      };
      timer = setTimeout(poll, 1200);
      onCleanup(() => {
        active = false;
        clearTimeout(timer);
      });
    });
  }

  private readLocation(): Destination {
    const params = new URLSearchParams(location.search);
    const id = params.get('vorgang') ?? '';
    const page = params.get('ansicht');
    if (page === 'import' || page === 'partner') return { page };
    if (page === 'lager') return { page, sku: params.get('artikel')?.slice(0, 100) || undefined };
    if (page === 'wissen' || location.hash === '#policy-title') return { page: 'wissen' };
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) {
      return { page: params.get('demo') === '1' && page !== 'vorgaenge' ? 'import' : 'vorgaenge' };
    }
    const section = params.get('bereich');
    if (section === 'prognose' || section === 'lieferanten' || section === 'audit') {
      return { page: 'vorgang', id, section };
    }
    if (location.hash === '#forecast-section') return { page: 'vorgang', id, section: 'prognose' };
    if (location.hash === '#suppliers-title') return { page: 'vorgang', id, section: 'lieferanten' };
    return { page: 'vorgang', id, section: 'uebersicht', receipt: location.hash === '#receiving-title' };
  }

  protected urlFor(destination: Destination): string {
    const link = new URL(location.pathname, location.origin);
    if (destination.page === 'vorgang') {
      link.searchParams.set('vorgang', destination.id);
      if (destination.section !== 'uebersicht') link.searchParams.set('bereich', destination.section);
      if (destination.receipt) link.hash = 'receiving-title';
    } else if (destination.page !== 'vorgaenge' || this.guide()) {
      link.searchParams.set('ansicht', destination.page);
      if (destination.page === 'lager' && destination.sku) link.searchParams.set('artikel', destination.sku);
    }
    if (this.guide()) link.searchParams.set('demo', '1');
    return link.href;
  }

  protected detailLink(id: string, section: Section, receipt = false): string {
    return this.urlFor({ page: 'vorgang', id, section, receipt });
  }

  protected follow(event: MouseEvent, destination: Destination): void {
    if (!this.isLocalClick(event)) return;
    event.preventDefault();
    this.navigate(destination);
  }

  private isLocalClick(event: MouseEvent): boolean {
    return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  }

  private navigate(destination: Destination): void {
    const link = this.urlFor(destination);
    if (location.href !== link) window.history.pushState(null, '', link);
    this.destination.set(destination);
    this.error.set('');
    this.note.set('');
    this.focusPage();
  }

  private focusPage(): void {
    requestAnimationFrame(() => {
      const destination = this.destination();
      const receipt = destination.page === 'vorgang' && destination.receipt
        ? document.getElementById('receiving-title') : null;
      if (receipt) {
        receipt.focus({ preventScroll: true });
        receipt.scrollIntoView({ block: 'start' });
      } else {
        window.scrollTo(0, 0);
        document.getElementById('page-title')?.focus({ preventScroll: true });
      }
    });
  }

  protected restoreLocation(): void {
    this.guide.set(new URLSearchParams(location.search).get('demo') === '1');
    this.destination.set(this.readLocation());
    this.error.set('');
    this.note.set('');
    if (this.session() && !this.busy()) void this.run(() => this.loadDestination());
    this.focusPage();
  }

  private async loadDestination(): Promise<void> {
    const destination = this.destination();
    if ((destination.page === 'import' && !this.session()?.canPlan) || (destination.page === 'partner' && !this.session()?.canApprove)) {
      const cases: Destination = { page: 'vorgaenge' };
      this.destination.set(cases);
      window.history.replaceState(null, '', this.urlFor(cases));
    } else if (destination.page === 'vorgang' && this.proposal()?.id !== destination.id) {
      await this.details(destination.id);
      if (destination.receipt && this.destination() === destination) this.focusPage();
    }
  }

  protected startDemo(): void {
    this.clearSelection();
    this.guide.set(true);
    this.navigate({ page: 'import' });
  }

  protected switchToApprover(): void {
    this.logout();
    this.username = 'approver';
  }

  protected switchToWarehouse(): void {
    this.logout();
    this.username = 'warehouse';
  }

  protected copyProposalLink(): void {
    this.copyText(this.proposalLink(), 'Vorgangslink kopiert.',
      'Markiere den Vorgangslink unter „Vorgang teilen“ und kopiere ihn manuell.');
  }

  protected copyReceipt(reference: string): void {
    this.copyText(reference, 'ERP-Referenz kopiert.',
      'Markiere die ERP-Referenz und kopiere sie manuell.');
  }

  private copyText(value: string, success: string, fallback: string): void {
    void this.run(async () => {
      try {
        await navigator.clipboard.writeText(value);
        this.note.set(success);
      } catch {
        this.note.set(fallback);
      }
    });
  }

  protected auditLabel(action: string): string {
    if (action.startsWith('FAILED:')) return 'Zustellung ohne Quittung beendet';
    if (action.startsWith('RETRY:')) return 'Automatischer Wiederholungsversuch';
    const labels: Record<string, string> = {
      APPROVED: 'Vom Einkauf freigegeben',
      RETRY_REQUESTED: 'Erneute Zustellung angefordert',
      REJECTED: 'Vom Einkauf abgelehnt',
      SENT: 'ERP-Quittung gespeichert',
      GOODS_RECEIVED: 'Wareneingang gebucht',
      GOODS_RECEIPT_CORRECTED: 'Wareneingang korrigiert',
    };
    return labels[action] ?? action;
  }

  protected receiptBooked(id: string): void {
    this.invalidateWorklist();
    void this.run(async () => {
      const entries = await this.api.audit(id);
      if (this.proposal()?.id === id) this.audit.set(entries);
    });
  }

  protected login(): void {
    void this.run(async () => {
      try {
        const user = await this.api.login(this.username, this.password);
        this.session.set(user);
        this.loadSavedViews();
        if (user.canReceive && this.page() === 'vorgaenge' && !new URLSearchParams(location.search).has('ansicht')) {
          const home: Destination = { page: 'lager' };
          this.destination.set(home);
          window.history.replaceState(null, '', this.urlFor(home));
        }
        await this.loadDestination();
      } finally {
        this.password = '';
      }
    });
  }

  protected logout(): void {
    this.api.logout();
    this.approvedCafe.set([]);
    this.session.set(null);
    this.worklist.set(null);
    this.listLoading.set(true);
    this.savedViews.set([]);
    this.viewName = '';
    this.resultPage.set(1);
    this.search.set('');
    this.statusFilter.set('');
    this.queue.set('all');
    this.clearSelection();
    this.error.set('');
    this.note.set('');
    this.password = '';
  }

  protected changeQueue(queue: Queue): void {
    this.queue.set(queue);
    this.resultPage.set(1);
  }

  private canUseQueue(queue: Queue): boolean {
    const user = this.session();
    return queue === 'all' || !!user?.canApprove || (queue === 'receiving' && !!user?.canReceive);
  }

  protected changeSearch(value: string): void {
    this.search.set(value);
    this.resultPage.set(1);
  }

  protected changeStatus(status: Status | ''): void {
    this.statusFilter.set(status);
    this.resultPage.set(1);
  }

  protected applyView(view: SavedView): void {
    this.changeQueue(view.queue);
    this.changeSearch(view.search);
    this.changeStatus(view.status);
  }

  protected saveView(): void {
    const name = this.viewName.trim().slice(0, 40);
    if (!name) return;
    const views = this.savedViews().filter(view => view.name !== name);
    if (views.length >= 8) {
      this.error.set('Du kannst bis zu acht Filter speichern. Entferne zuerst einen vorhandenen Filter.');
      return;
    }
    const queue = this.queue();
    this.storeViews([...views, { name, queue, search: this.search(), status: queue === 'all' ? this.statusFilter() : '' }]);
    this.viewName = '';
  }

  protected removeView(name: string): void {
    this.storeViews(this.savedViews().filter(view => view.name !== name));
  }

  private viewStorageKey(): string {
    return 'supplychain.views.' + this.session()?.username;
  }

  private loadSavedViews(): void {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(this.viewStorageKey()) ?? '[]');
      if (!Array.isArray(raw)) return;
      this.savedViews.set(raw.filter((view): view is SavedView =>
        view && typeof view.name === 'string' && typeof view.search === 'string' &&
        Object.hasOwn(QUEUE_LABELS, view.queue) && this.canUseQueue(view.queue) &&
        (view.status === '' || this.statuses.includes(view.status))).slice(0, 8));
    } catch {
      this.savedViews.set([]);
    }
  }

  private storeViews(views: SavedView[]): void {
    try {
      localStorage.setItem(this.viewStorageKey(), JSON.stringify(views));
      this.savedViews.set(views);
      this.error.set('');
    } catch {
      this.error.set('Dieser Browser konnte die gespeicherten Filter nicht aktualisieren.');
    }
  }

  private clearSelection(): void {
    this.proposal.set(null);
    this.comparison.set(null);
    this.comparisonError.set('');
    this.clearExplanation();
    this.rejectionReason = '';
    this.audit.set([]);
    this.history.set([]);
    this.batch.set(null);
    this.filename.set('');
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
    const source = this.destination();
    void this.run(async () => {
      const proposal = await this.api.plan(this.importId, batch);
      if (this.destination() === source) await this.showOrder(proposal.id, source);
      this.invalidateWorklist();
      if (this.currentProposal()?.id === proposal.id) this.note.set('Absatzdaten importiert und Vorschlag berechnet.');
    });
  }

  protected open(event: MouseEvent, id: string, receipt = false): void {
    if (!this.isLocalClick(event)) return;
    event.preventDefault();
    const source = this.destination();
    void this.run(() => this.showOrder(id, source, receipt));
  }

  private async showOrder(id: string, source: Destination, receipt = false): Promise<void> {
    await this.details(id);
    if (this.destination() === source) this.navigate({ page: 'vorgang', id, section: 'uebersicht', receipt });
  }

  protected readonly cafeVersion=signal(0);
  protected refresh(): void {
    this.cafeVersion.update(n=>n+1);
    void this.run(async () => {
      this.invalidateWorklist();
      const destination = this.destination();
      if (destination.page === 'vorgang') await this.details(destination.id);
      this.deliveryRestart.update(value => value + 1);
    });
  }

  protected refreshWorklistWhenVisible(): void {
    if (document.visibilityState === 'visible' && this.session() && this.page() === 'vorgaenge') {
      this.invalidateWorklist();
    }
  }

  protected approve(dialog: HTMLDialogElement, id: string): void {
    const order = this.currentProposal();
    if (!dialog.open || this.busy() || !this.session()?.canApprove ||
        order?.id !== id || order.status !== 'PROPOSED' || order.quantity <= 0) return;
    dialog.close();
    void this.run(async () => {
      await this.api.approve(id);
      await this.details(id);
      this.invalidateWorklist();
      this.note.set('Freigabe erfasst. Den aktuellen Stand findest du unter ERP-Zustellung.');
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
      this.invalidateWorklist();
      this.note.set('Ablehnung und Begründung wurden gespeichert.');
    });
  }

  protected explain(): void {
    const proposal = this.currentProposal();
    if (!proposal) return;
    void this.run(async () => {
      this.clearExplanation();
      this.explanationLoading.set(true);
      const offers = this.decisionOffers();
      const timelyPrice = offers?.bestTimely?.netTotal;
      const lateOfferMatters = timelyPrice === undefined || offers?.planned?.withinHorizon === false ||
        this.comparison()?.offers.some(offer => !offer.withinHorizon && offer.netTotal < timelyPrice);
      const source = offers
        ? { document: 'EINKAUF-01', version: 1, section: lateOfferMatters ? 1 : 2 }
        : { document: 'LAGER-01', version: 1, section: 1 };
      try {
        const [result, policy] = await Promise.allSettled([
          this.api.explain(proposal.id),
          this.api.policySource(source),
        ]);
        if (result.status === 'fulfilled') this.explanation.set(result.value);
        if (policy.status === 'fulfilled') this.decisionPolicy.set(policy.value);
        else this.decisionPolicyUnavailable.set(true);
        if (result.status === 'rejected') throw result.reason;
      } finally {
        this.explanationLoading.set(false);
      }
    });
  }

  protected openScenario(): void {
    this.scenarioOpen.set(true);
    requestAnimationFrame(() => document.getElementById('scenario-days')?.focus());
  }

  private clearExplanation(): void {
    this.scenarioOpen.set(false);
    this.explanation.set(null);
    this.decisionPolicy.set(null);
    this.decisionPolicyUnavailable.set(false);
  }

  protected retry(): void {
    const id = this.proposal()?.id;
    if (!id) return;
    void this.run(async () => {
      await this.api.retry(id);
      await this.details(id);
      this.invalidateWorklist();
      this.note.set('Erneute Zustellung mit derselben Bestell-ID eingeplant.');
    });
  }

  private invalidateWorklist(): void {
    this.listRevision.update(value => value + 1);
  }

  private async details(id: string): Promise<void> {
    const [proposal, audit, history] = await Promise.all([
      this.api.read(id), this.api.audit(id), this.api.history(id),
    ]);
    if (this.proposal()?.id !== id) {
      this.clearExplanation();
      this.rejectionReason = '';
    }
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
    const source = this.destination();
    this.busy.set(true);
    this.note.set('');
    this.error.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Ein unerwarteter Fehler ist aufgetreten.');
    } finally {
      this.busy.set(false);
      const current = this.destination();
      if (this.session() && current !== source &&
          ((current.page === 'vorgang' && !this.currentProposal()) || (current.page === 'import' && !this.session()?.canPlan))) {
        void this.run(() => this.loadDestination());
      }
    }
  }
}

bootstrapApplication(Workbench, { providers: [{ provide: LOCALE_ID, useValue: 'de-DE' }] })
  .catch(console.error);
