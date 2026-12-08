export interface Session {
  username: string;
  canPlan: boolean;
  canApprove: boolean;
  canAudit?: boolean;
}

export interface Day { date: string; units: number }

export interface Batch {
  sku: string;
  days: Day[];
}

export type Status = 'PROPOSED' | 'APPROVED' | 'SENT' | 'FAILED' | 'REJECTED';
export interface Summary {
  id: string;
  sku: string;
  status: Status;
  quantity: number;
}

export interface InventoryPosition {
  reserved: number;
  safetyStock: number;
  inbound: number;
  horizonEnd: string;
}

export interface ForecastEvaluation {
  selectionStart: string;
  selectionEnd: string;
  testStart: string;
  testEnd: string;
  selected: { mae: number; wape: number | null };
  baseline: { mae: number; wape: number | null };
}

export interface Proposal extends Summary {
  supplier: string;
  onHand: number;
  leadDays: number;
  externalReference: string | null;
  inventoryPosition?: InventoryPosition | null;
  forecast: { model: string; cutoff: string; demand: number; candidateMae: number; baselineMae: number; daily?: Day[]; evaluation?: ForecastEvaluation };
}

export interface SupplierComparison {
  currency: string;
  plannedSupplier: string;
  offers: {
    supplier: string;
    unitPrice: number;
    minimumQuantity: number;
    orderQuantity: number;
    leadDays: number;
    expectedOn: string;
    withinHorizon: boolean;
    netTotal: number;
  }[];
}

export interface Explanation {
  mode: 'model' | 'facts';
  model: string | null;
  tool: string | null;
  interpretation: string | null;
  facts: {
    sku: string;
    quantity: number;
    onHand: number;
    demand: number;
    offers: SupplierComparison['offers'];
  };
}

export interface AuditEntry {
  action: string;
  actor: string;
  occurred_at: string;
  reason?: string | null;
}

export class Api {
  private authorization = '';

  async login(user: string, password: string): Promise<Session> {
    const bytes = new TextEncoder().encode(user + ':' + password);
    this.authorization = 'Basic ' + btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
    try {
      return await this.request<Session>('/session');
    } catch (error) {
      this.logout();
      throw error;
    }
  }

  logout(): void {
    this.authorization = '';
  }

  recent() {
    return this.request<Summary[]>('/proposals');
  }

  read(id: string) {
    return this.request<Proposal>('/proposals/' + encodeURIComponent(id));
  }

  suppliers(id: string) {
    return this.request<SupplierComparison>('/proposals/' + encodeURIComponent(id) + '/suppliers');
  }

  history(id: string) {
    return this.request<Day[]>('/proposals/' + encodeURIComponent(id) + '/history');
  }

  audit(id: string) {
    return this.request<AuditEntry[]>('/proposals/' + encodeURIComponent(id) + '/audit');
  }

  async plan(id: string, batch: Batch) {
    await this.request('/imports/' + id, 'PUT', batch);
    return this.request<Proposal>('/proposals/' + id, 'PUT');
  }

  retry(id: string) {
    return this.request<Proposal>('/proposals/' + id + '/retry', 'POST');
  }

  reject(id: string, reason: string) {
    return this.request<Proposal>('/proposals/' + id + '/rejection', 'POST', { reason });
  }

  explain(id: string) {
    return this.request<Explanation>('/proposals/' + id + '/explanation', 'POST', undefined, 46000);
  }

  approve(id: string) {
    return this.request<Proposal>('/proposals/' + id + '/approval', 'POST');
  }

  private async request<T>(path: string, method = 'GET', body?: Batch | { reason: string }, timeout = 12000): Promise<T> {
    let response: Response;
    try {
      response = await fetch('/api' + path, {
        method, cache: 'no-store', credentials: 'omit',
        headers: { Authorization: this.authorization, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
    } catch {
      throw new Error('Das ERP ist momentan nicht erreichbar. Bitte erneut versuchen.');
    }
    if (!response.ok) {
      const problem = await response.json().catch(() => null);
      const messages: Record<number, string> = {
        400: 'Ungültige Absatzdaten. Prüfe SKU, Datum und Stückzahlen.',
        401: 'Benutzername oder Passwort wurde nicht akzeptiert.',
        403: 'Dieses Konto darf diese Aktion nicht ausführen.',
        404: 'Artikel oder Vorgang wurde nicht gefunden.',
        409: 'Der Vorgang steht im Konflikt mit bereits gespeicherten Daten.',
        502: 'Der Prognosedienst ist vorübergehend nicht verfügbar.',
      };
      if (response.status === 409 && path.endsWith('/approval')
          && problem?.detail?.startsWith('Inventory position changed')) {
        throw new Error('Bestand oder Wareneingänge haben sich geändert. Bitte die Absatzdaten erneut laden und einen neuen Vorschlag berechnen.');
      }
      throw new Error(messages[response.status] || problem?.title || 'Der Vorgang konnte nicht abgeschlossen werden.');
    }
    return response.json();
  }
}
