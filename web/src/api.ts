export interface Session {
  username: string;
  canPlan: boolean;
  canApprove: boolean;
  canAudit?: boolean;
  canReceive?: boolean;
  nemotronAvailable?: boolean;
  erpNext?:boolean;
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

export type Queue = 'all' | 'approval' | 'delivery' | 'receiving';

export interface WorklistResult {
  items: (Summary & {
    supplier: string;
    externalReference: string | null;
    remaining: number | null;
    expectedOn: string | null;
  })[];
  counts: Record<Queue, number>;
  total: number;
  page: number;
  pages: number;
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

export interface Material {sku:string;name:string;profile:string;unit:string;quantity:number|null;version:number}
export interface Hit {title:string;url:string;snippet:string}
export interface Vendor { reliability?:number|null; id: string; name: string; email: string; phone: string; version: number }
export interface Terms { sku: string; price: number; minimum: number; days: number }
export interface Directory {searchEnabled:boolean; products: {sku:string;name:string;unit:string;profile:string}[]; entries: { supplier: Vendor; offers: Terms[] }[] }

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

export interface PolicySource {
  document: string;
  version: number;
  section: number;
  title: string;
  heading: string;
  body: string;
}

export interface PolicyAnswer {
  mode: 'model' | 'search' | 'none';
  selected: PolicySource | null;
  sources: PolicySource[];
}

export interface ChatTurn { question: string; answer: string }

export interface AssistantAnswer {
  analysis?: string | null;
  findings?: { title: string; evidence: string; analysis: string | null }[];
  tool: 'ingredient_facts' | 'supplier_help' | 'review_procurement' | 'get_receiving_summary' | 'get_proposal_facts' | 'search_policies' | 'simulate_delivery_delay';
  mode: 'model' | 'facts';
  message: string;
  destination: 'directory' | 'receiving' | 'forecast' | null;
  source: PolicySource | null;
  scenario: {
    cutoff: string;
    horizonEnd: string;
    plannedArrival: string;
    simulatedArrival: string;
    delayDays: number;
    plannedShortage: number;
    simulatedShortage: number;
    alternative: { supplier: string; expectedOn: string; orderQuantity: number; netTotal: number; currency: string } | null;
  } | null;
}

export interface AuditEntry {
  action: string;
  actor: string;
  occurred_at: string;
  reason?: string | null;
}

export interface ReceiptSummary {
  ordered: number;
  received: number;
  remaining: number;
  onHand: number;
}

export interface ReceiptBooking {
  id: string;
  deliveryNote: string | null;
  quantity: number;
  correctable: number;
  actor: string;
  bookedAt: string;
}

export interface InventoryArticle {
  sku: string;
  name: string;
  onHand: number;
  reserved: number;
  open: number;
}

export interface InventoryCatalog {
  items: InventoryArticle[];
  total: number;
  page: number;
  pages: number;
}

export interface InventoryDetail {
  article: InventoryArticle;
  inbound: {
    reference: string;
    proposalId: string | null;
    status: Status | null;
    expectedOn: string;
    ordered: number;
    received: number;
    remaining: number;
    externalReference: string | null;
  }[];
  movements: { id: string; proposalId: string; quantity: number; actor: string; bookedAt: string;
    deliveryNote: string | null; receiptId: string | null; reason: string | null }[];
  movementTotal: number;
}

export class ReceiptRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export type Ingredient={id:string;name:string;unit:string};
export type CafeDraft={ location:string; day:string; need:number[]; stock:number[]; ingredients?:Ingredient[] };
export type CafeReview={ erp_reference?:string|null; draft:boolean; id:string; payload:CafeDraft; decision:'APPROVED'|'REJECTED'|null; submitted_at:string; submitted_by:string; decided_by:string|null };
export interface Candidate {id:string;sku:string;date:string;calculate:boolean}
export interface Risk {sku:string;available:number;safety:number;late:number;advice:string}
export interface Month {period:string;approvals:number;units:number;cost:number|null;priced:number|null;pizza:number|null;cafe:number|null}
export interface Report {
 months: Month[];
 stock:{sku:string;name:string;physical:number;available:number;safety:number;late:number;valuation:number|null}[];
 vendors:{supplier:string;orders:number;ordered:number;received:number;overdue:number}[];
 forecasts:{sku:string;cutoff:string;candidate:number|null;baseline:number|null}[];
 savings?:{sku:string;ref:string;supplier:string;potential:number}[];
}
export class Api {
  dashboard(){return this.request<Report>('/dashboard');}
  reportSummary(){return this.request<{text:string}>('/dashboard/summary','POST',undefined,22000);}
  risks(){return this.request<Risk[]>('/guide/risks');}
  memory(){return this.request<ChatTurn[]>('/guide/memory');}
  saveMemory(history:ChatTurn[]){return this.request<boolean>('/guide/memory','POST',{history});}
  calculate(id:string){return this.request<Proposal>('/proposals/'+encodeURIComponent(id),'PUT');}
  guide(page:string,question:string,history:ChatTurn[],cloud:boolean){return this.request<{message:string;mode:string;analysis?:string;candidates:Candidate[];tools:string[]}>("/guide?page="+encodeURIComponent(page)+"&cloud="+cloud,"POST",{question,history},40000);}
  cafeList(){ return this.request<CafeReview[]>('/cafe-reviews'); }
  cafeSend(id:string,draft:CafeDraft,saveDraft=false){
    return this.request<{id:string}>('/cafe-reviews/'+id+(saveDraft?'?saveDraft=true':''),'PUT',draft);
  }
  askCafe(id:string, question:string, history:ChatTurn[], cloud:boolean){
    return this.request<AssistantAnswer>('/cafe-reviews/'+encodeURIComponent(id)+'/assistant'+(cloud?'?nemotron=true':''),'POST',{question,history},22000);
  }
  exportFood(id:string){
    return this.request<{reference:string}>('/cafe-reviews/'+encodeURIComponent(id)+'/erpnext','POST',undefined,26000);
  }
  cafeDecide(id:string,decision:'APPROVED'|'REJECTED'){
    return this.request<{id:string}>('/cafe-reviews/'+id+'/'+decision,'POST');
  }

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

  worklist(queue: Queue, search: string, status: Status | '', page: number) {
    const params = new URLSearchParams({ queue: queue.toUpperCase(), q: search.trim(), page: String(page) });
    if (status) params.set('status', status);
    return this.request<WorklistResult>('/proposals/worklist?' + params);
  }

  read(id: string) {
    return this.request<Proposal>('/proposals/' + encodeURIComponent(id));
  }

  ingredients(location:string){return this.request<Material[]>('/ingredients?location='+encodeURIComponent(location));}
  count(location:string,item:Material){
    return this.request<boolean>('/ingredients/'+encodeURIComponent(item.sku)+'?location='+encodeURIComponent(location),'PUT',{quantity:item.quantity!,version:item.version});
  }
  searchSuppliers(q:string){return this.request<Hit[]>('/suppliers/search?q='+encodeURIComponent(q));}
  directory() { return this.request<Directory>('/suppliers'); }

  saveVendor(vendor: Vendor, offers: Terms[]) {
    const {id, ...data} = vendor;
    return this.request<Vendor>('/suppliers/' + encodeURIComponent(id), 'PUT', {...data, offers});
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

  askPolicy(question: string) {
    return this.request<PolicyAnswer>('/policies/questions', 'POST', { question }, 24000);
  }

  policySource(source: Pick<PolicySource, 'document' | 'version' | 'section'>) {
    return this.request<PolicySource>('/policies/' + encodeURIComponent(source.document)
      + '/' + source.version + '/' + source.section);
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

  askAboutProposal(id: string, question: string, delayDays?: number, review = false, history: ChatTurn[] = [], cloud = false) {
    return this.request<AssistantAnswer>('/proposals/' + encodeURIComponent(id) + (cloud && review ? '/assistant?nemotron=true' : '/assistant'), 'POST', { question, delayDays, review, history }, review ? 49000 : 35000);
  }

  approve(id: string) {
    return this.request<Proposal>('/proposals/' + id + '/approval', 'POST');
  }

  receipts(id: string) {
    return this.request<ReceiptSummary>('/proposals/' + encodeURIComponent(id) + '/receipts');
  }

  inventory(search: string, openOnly: boolean, page: number) {
    return this.request<InventoryCatalog>('/inventory?' + new URLSearchParams({ q: search.trim(), openOnly: String(openOnly), page: String(page) }));
  }

  inventoryArticle(sku: string) {
    return this.request<InventoryDetail>('/inventory/' + encodeURIComponent(sku));
  }

  receiptBookings(id: string) {
    return this.request<ReceiptBooking[]>('/proposals/' + encodeURIComponent(id) + '/receipts/bookings');
  }

  bookReceipt(id: string, receiptId: string, quantity: number, deliveryNote?: string) {
    return this.request<ReceiptSummary>('/proposals/' + encodeURIComponent(id) + '/receipts/' + encodeURIComponent(receiptId),
      'PUT', { quantity, deliveryNote });
  }

  correctReceipt(id: string, receiptId: string, correctionId: string, quantity: number, reason: string) {
    return this.request<ReceiptSummary>('/proposals/' + encodeURIComponent(id) + '/receipts/' + encodeURIComponent(receiptId)
      + '/corrections/' + encodeURIComponent(correctionId), 'PUT', { quantity, reason });
  }

  private async request<T>(path: string, method = 'GET', body?: {quantity:number;version:number} | {history:ChatTurn[]} | (Omit<Vendor, "id"> & {offers: Terms[]}) | CafeDraft | Batch | { reason: string } | { question: string; delayDays?: number; review?: boolean; history?: ChatTurn[] }
    | { quantity: number; deliveryNote?: string; reason?: string }, timeout = 12000): Promise<T> {
    let response: Response;
    try {
      const send = () => fetch('/api' + path, {
        method, cache: 'no-store', credentials: 'omit',
        headers: { Authorization: this.authorization, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
      response = await send();
      if (path === '/session' && method === 'GET') {
        for (const delay of [500, 1000, 2000, 3000, 4000]) {
          if (![502, 503, 504].includes(response.status)) break;
          await new Promise(resolve => setTimeout(resolve, delay));
          response = await send();
        }
      }
    } catch {
      throw new Error('Das ERP ist momentan nicht erreichbar. Bitte erneut versuchen.');
    }
    if (!response.ok) {
      if(path.startsWith('/suppliers/search?') && response.status===429)
        throw new Error('Das kostenlose Suchlimit ist erreicht. Bitte später erneut versuchen oder den Weblink verwenden.');
      if(path.startsWith('/suppliers/search?') && response.status>=500)
        throw new Error('Tavily ist gerade nicht erreichbar. Bitte den Weblink verwenden.');
      if (path === '/session' && [502, 503, 504].includes(response.status)) {
        throw new Error('Das ERP ist noch nicht erreichbar. Bitte versuche die Anmeldung gleich erneut.');
      }
      const problem = await response.json().catch(() => null);
      if (path.startsWith('/imports/') && [400, 404, 409].includes(response.status)
          && typeof problem?.detail === 'string') {
        throw new Error(problem.detail);
      }
      if (path === '/policies/questions' && response.status === 400) {
        throw new Error('Gib eine Frage mit höchstens 300 Zeichen ein.');
      }
      if (path.endsWith('/assistant') && response.status === 400) {
        throw new Error('Gib eine Frage mit höchstens 300 Zeichen und für die Simulation 0 bis 28 ganze Kalendertage ein.');
      }
      if (path.startsWith('/suppliers/') && response.status === 409) throw new Error('Name bereits vergeben oder Eintrag zwischenzeitlich geändert. Bitte Liste neu laden.');
      if (path.startsWith('/suppliers/') && response.status === 400) throw new Error('Prüfe Kontaktdaten und Konditionen. Jeder Artikel darf nur einmal vorkommen.');
      const messages: Record<number, string> = {
        400: 'Ungültige Absatzdaten. Prüfe SKU, Datum und Stückzahlen.',
        401: 'Benutzername oder Passwort wurde nicht akzeptiert.',
        403: 'Dieses Konto darf diese Aktion nicht ausführen.',
        404: 'Artikel oder Vorgang wurde nicht gefunden.',
        409: 'Der Vorgang steht im Konflikt mit bereits gespeicherten Daten.',
        502: 'Der Prognosedienst ist vorübergehend nicht verfügbar.',
      };
      if (path.includes('/receipts')) {
        const message = response.status === 400 ? 'Prüfe Stückzahl, Lieferscheinnummer und Begründung.'
          : ([404, 409].includes(response.status) && typeof problem?.detail === 'string') ? problem.detail
          : (messages[response.status] || 'Der Wareneingang konnte nicht verarbeitet werden.');
        throw new ReceiptRequestError(response.status, message);
      }
      if (response.status === 409 && path.endsWith('/approval')
          && problem?.detail?.startsWith('Inventory position changed')) {
        throw new Error('Bestand oder Wareneingänge haben sich geändert. Bitte die Absatzdaten erneut laden und einen neuen Vorschlag berechnen.');
      }
      throw new Error(messages[response.status] || problem?.title || 'Der Vorgang konnte nicht abgeschlossen werden.');
    }
    return response.json();
  }
}
