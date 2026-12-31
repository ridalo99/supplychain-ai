import { Component, computed, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ReceiptBooking, ReceiptRequestError, ReceiptSummary } from './api';

type PendingReceipt = { id: string; quantity: number } &
  ({ receiptId?: undefined; deliveryNote?: string } | { receiptId: string; reason: string; deliveryNote?: undefined });

@Component({
  selector: 'sc-receiving',
  imports: [FormsModule],
  templateUrl: './receiving.html',
})
export class Receiving {
  readonly api = input.required<Api>();
  readonly orderId = input.required<string>();
  readonly canBook = input.required<boolean>();
  readonly booked = output<string>();
  protected quantity: number | null = null;
  protected deliveryNote = '';
  protected correctionQuantity: number | null = null;
  protected reason = '';
  protected readonly bookings = signal<ReceiptBooking[]>([]);
  protected readonly selectedId = signal('');
  protected readonly selected = computed(() => this.bookings().find(booking => booking.id === this.selectedId()));
  protected readonly summary = signal<ReceiptSummary | null>(null);
  protected readonly pending = signal<PendingReceipt | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly note = signal('');
  private readonly storagePrefix = 'supplychain.receipt.';

  constructor() {
    effect(() => {
      const id = this.orderId();
      const saved = this.restore(id);
      this.quantity = saved && !saved.receiptId ? saved.quantity : null;
      this.deliveryNote = saved && !saved.receiptId ? saved.deliveryNote ?? '' : '';
      this.correctionQuantity = saved?.receiptId ? saved.quantity : null;
      this.reason = saved?.receiptId ? saved.reason : '';
      this.selectedId.set(saved?.receiptId ?? '');
      this.bookings.set([]);
      this.pending.set(saved);
      this.summary.set(null);
      this.error.set('');
      this.note.set('');
      void this.load(id);
    });
  }

  protected refresh(): void {
    this.error.set('');
    void this.load(this.orderId());
  }

  protected validQuantity(): boolean {
    const quantity = this.quantity;
    return quantity !== null && Number.isInteger(quantity) && quantity > 0
      && quantity <= (this.summary()?.remaining ?? 0);
  }

  protected fillRemaining(): void {
    this.quantity = this.summary()?.remaining ?? null;
  }

  protected validBooking(): boolean {
    return this.validQuantity() && this.deliveryNote.trim().length > 0 && this.deliveryNote.length <= 80;
  }

  protected selectCorrection(id: string): void {
    this.selectedId.set(id);
    this.correctionQuantity = null;
    this.reason = '';
    this.error.set('');
    this.note.set('');
    if (id) requestAnimationFrame(() => document.getElementById('correction-quantity')?.focus());
  }

  protected validCorrection(): boolean {
    const quantity = this.correctionQuantity;
    return quantity !== null && Number.isInteger(quantity) && quantity > 0 &&
      quantity <= (this.selected()?.correctable ?? 0) && this.reason.trim().length > 0 && this.reason.length <= 300;
  }

  protected submit(): void {
    if (this.busy() || !this.canBook()) return;
    const pending = this.pending();
    if (pending && !pending.receiptId) {
      void this.book(this.orderId(), pending);
    } else if (!pending && this.validBooking() && this.quantity !== null) {
      void this.book(this.orderId(), { id: crypto.randomUUID(), quantity: this.quantity, deliveryNote: this.deliveryNote.trim() });
    }
  }

  protected submitCorrection(): void {
    if (this.busy() || !this.canBook()) return;
    const pending = this.pending();
    if (pending?.receiptId) {
      void this.book(this.orderId(), pending);
    } else if (!pending && this.validCorrection() && this.correctionQuantity !== null) {
      void this.book(this.orderId(), { id: crypto.randomUUID(), receiptId: this.selectedId(),
        quantity: this.correctionQuantity, reason: this.reason.trim() });
    }
  }

  private async book(id: string, receipt: PendingReceipt): Promise<void> {
    this.busy.set(true);
    this.save(id, receipt);
    this.pending.set(receipt);
    this.note.set('');
    this.error.set('');
    try {
      const summary = receipt.receiptId
        ? await this.api().correctReceipt(id, receipt.receiptId, receipt.id, receipt.quantity, receipt.reason)
        : await this.api().bookReceipt(id, receipt.id, receipt.quantity, receipt.deliveryNote);
      this.save(id, null);
      if (this.orderId() !== id) return;
      this.summary.set(summary);
      this.pending.set(null);
      if (receipt.receiptId) {
        this.selectCorrection('');
        this.note.set(receipt.quantity + ' Stück zurückgebucht. Die Restmenge wurde geöffnet.');
      } else {
        this.quantity = null;
        this.deliveryNote = '';
        this.note.set(receipt.quantity + ' Stück im Lagerbestand gebucht.');
      }
      this.booked.emit(id);
      await this.load(id);
    } catch (error) {
      const rejected = error instanceof ReceiptRequestError && [400, 401, 403, 404, 409].includes(error.status);
      if (rejected) this.save(id, null);
      if (this.orderId() !== id) return;
      if (rejected) {
        this.pending.set(null);
        this.error.set(error.message);
        await this.load(id);
      } else {
        this.error.set('Die Buchung konnte nicht bestätigt werden. Sende denselben Versuch erneut, um den Stand zu klären.');
      }
    } finally {
      if (this.orderId() === id) this.busy.set(false);
    }
  }

  private async load(id: string): Promise<void> {
    this.busy.set(true);
    try {
      const [summary, bookings] = await Promise.all([this.api().receipts(id), this.api().receiptBookings(id)]);
      if (this.orderId() === id) {
        this.summary.set(summary);
        this.bookings.set(bookings);
      }
    } catch {
      if (this.orderId() === id) this.error.set('Der Wareneingang konnte nicht geladen werden. Aktualisiere den Stand.');
    } finally {
      if (this.orderId() === id) this.busy.set(false);
    }
  }

  private restore(id: string): PendingReceipt | null {
    try {
      return JSON.parse(sessionStorage.getItem(this.storagePrefix + id) ?? 'null');
    } catch {
      return null;
    }
  }

  private save(id: string, pending: PendingReceipt | null): void {
    try {
      const key = this.storagePrefix + id;
      if (pending) sessionStorage.setItem(key, JSON.stringify(pending));
      else sessionStorage.removeItem(key);
    } catch {
      // The active component still retains the retry key if browser storage is disabled.
    }
  }
}
