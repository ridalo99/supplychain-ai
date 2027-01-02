import { Component, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, Directory, Terms, Vendor } from './api';

@Component({
  selector: 'sc-directory',
  imports: [FormsModule],
  styles: [`
    .row {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:12px 0}
    article {border-top:1px solid var(--line);overflow-wrap:anywhere}
    .fields {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr));gap:12px;margin:12px 0}
    label,select,input {min-width:0;width:100%} input,select {display:block;margin-top:6px}
    fieldset {border:0;padding:0;min-width:0} p {margin:5px 0}
  `],
  template: `
    @if (error()) { <p role="alert" class="feedback error">{{error()}}</p> }
    @if (notice()) { <p role="status" class="feedback">{{notice()}}</p> }
    @if (draft(); as vendor) {
      <form class="panel" (ngSubmit)="save()" #form="ngForm">
        <h2>{{vendor.version ? 'Lieferant bearbeiten' : 'Lieferant anlegen'}}</h2>
        <fieldset [disabled]="busy()">
          <div class="fields">
            <label>Firmenname<input name="name" required maxlength="100" [(ngModel)]="vendor.name"></label>
            <label>E-Mail<input type="email" email name="email" maxlength="200" [(ngModel)]="vendor.email"></label>
            <label>Telefon<input type="tel" name="phone" maxlength="50" [(ngModel)]="vendor.phone"></label>
          </div>
          <h3>Artikelkonditionen</h3>
          <p class="muted">Optional für den Angebotsvergleich. Bestehende Bestellungen bleiben unverändert.</p>
          @for (offer of offers; track offer; let i = $index) {
            <div class="fields">
              <label>Artikel<select required [name]="'sku'+i" [(ngModel)]="offer.sku" [disabled]="i < existing">
                @for (product of data()?.products; track product.sku) {
                  <option [value]="product.sku">{{product.sku}} · {{product.name}}</option>
                }
              </select></label>
              <label>Stückpreis netto (€)<input type="number" step="0.01" min="0.01" max="99999999.99" required [name]="'price'+i" [(ngModel)]="offer.price"></label>
              <label>Mindestmenge<input type="number" min="1" max="2147483647" required [name]="'qty'+i" [(ngModel)]="offer.minimum"></label>
              <label>Lieferzeit (Tage)<input type="number" min="1" max="365" required [name]="'days'+i" [(ngModel)]="offer.days"></label>
              @if (i >= existing) { <button type="button" class="secondary" (click)="offers.splice(i,1)">Zeile entfernen</button> }
            </div>
          }
          @if (available()) { <button type="button" class="secondary" (click)="add()">Artikel hinzufügen</button> }
          <div class="row"><button type="submit" [disabled]="form.invalid || !vendor.name.trim()">Lieferant speichern</button>
            <button type="button" class="secondary" (click)="cancel()">Abbrechen</button></div>
        </fieldset>
      </form>
    } @else {
      <section class="panel">
        <div class="row"><h2>Lieferantenverzeichnis</h2>
          <button type="button" [disabled]="busy() || !data()" (click)="edit()">Lieferant anlegen</button></div>
        <details open>
          <summary>Lieferanten im Internet finden</summary>
          <p>Produkt und optional den Ort eingeben. Erst beim Öffnen der Websuche wird der Suchtext an den Suchdienst übermittelt.</p>
          <div class="fields">
            <label>Produkt<input maxlength="100" [(ngModel)]="product" placeholder="z. B. Pizzamehl"></label>
            <label>Ort oder PLZ<input maxlength="65" [(ngModel)]="place"></label>
          </div>
          @if(product.trim()){
            <a [href]="searchUrl()" target="_blank" rel="noopener noreferrer">Im Web nach Lieferanten suchen ↗</a>
          }
          <h3>Recherchierte Anbieter</h3>
          <p class="muted">Vorauswahl für Deutschland. Liefergebiet, Preise und Verfügbarkeit beim Anbieter prüfen.</p>
          @for(source of matches();track source.url){
            <div class="row"><div><a [href]="source.url" target="_blank" rel="noopener noreferrer">{{source.name}} ↗</a>
              <p>{{source.label}}</p></div>
              <button type="button" class="secondary" [disabled]="busy() || !data()" (click)="prepare(source.name)">Als Lieferant vorbereiten</button>
            </div>
          } @empty {<p>Kein passender Eintrag in der Vorauswahl. Nutze die Websuche.</p>}
        </details>
        <label>Lieferanten suchen<input type="search" [(ngModel)]="term" placeholder="Firma oder Artikelnummer"></label>
        @for (entry of filtered(); track entry.supplier.id) {
          <article class="row"><div><strong>{{entry.supplier.name}}</strong>
            <p>{{entry.supplier.email}} {{entry.supplier.phone}}</p>
            @for (item of entry.offers; track item.sku) {
              <p class="muted">{{item.sku}} · {{item.price.toFixed(2).replace('.', ',')}} € netto · ab {{item.minimum}} Stück · {{item.days}} Tage</p>
            }
          </div><button type="button" class="secondary" (click)="edit(entry.supplier, entry.offers)">Bearbeiten</button></article>
        } @empty { <p>{{busy() ? 'Lade Lieferanten …' : 'Keine Treffer'}}</p> }
        <button type="button" class="secondary" [disabled]="busy()" (click)="load()">Liste neu laden</button>
      </section>
    }
  `
})
export class SupplierDirectory {
  readonly api = input.required<Api>();
  readonly data = signal<Directory | null>(null);
  readonly draft = signal<Vendor | null>(null);
  readonly error = signal('');
  readonly notice = signal('');
  readonly busy = signal(false);
  product='';
  place='';
  readonly sources=[
    {name:'CHEFS CULINAR',label:'Gastronomie und Lebensmittel',tags:'pizza mehl pizzamehl mozzarella salami schinken tomaten milch croissants café cafe kaffee pilze zutaten',url:'https://www.chefsculinar.de/kunde-werden.htm'},
    {name:'Jacobs Professional',label:'Kaffee für Geschäftskunden',tags:'kaffeebohnen bohnen café cafe',url:'https://www.jacobs-professional.de/kategorie/kaffee'},
    {name:'123Kugellager',label:'Rillenkugellager 6205',tags:'lager brg-6205',url:'https://www.123kugellager.de/kugellager-gehauselager/rillenkugellager/einreihig/6205'},
    {name:'KSB',label:'Wasserpumpen',tags:'pmp-450',url:'https://www.ksb.com/de-de/produkte/produktbauarten/wasserpumpe'},
    {name:'Air Fresh Service Industriefilter GmbH',label:'Industriefilter',tags:'flt-084',url:'https://www.filtertechnik.de/kontakt/'}
  ];
  matches(){return this.sources.filter(s=>this.product.trim().toLowerCase().split(/\s+/).every(t=>
    [s.name,s.label,s.tags].join(' ').toLowerCase().includes(t)));}
  searchUrl(){return 'https://www.google.com/search?q='+encodeURIComponent([this.product.trim(),'Lieferant Großhandel',this.place.trim()].join(' ').trim());}
  prepare(name:string){
    const found=this.data()?.entries.find(e=>e.supplier.name.toLowerCase()===name.toLowerCase());
    if(found){this.edit(found.supplier,found.offers);return;}
    this.edit();this.draft.update(d=>d?{...d,name}:null);
  }
  term = '';
  offers: Terms[] = [];
  existing = 0;
  ngOnInit() { void this.load(); }
  filtered() {
    const q = this.term.trim().toLowerCase();
    return this.data()?.entries.filter(e => e.supplier.name.toLowerCase().includes(q)
      || e.offers.some(o => o.sku.toLowerCase().includes(q))) ?? [];
  }
  available() { return this.data()?.products.find(p => !this.offers.some(o => o.sku === p.sku)); }
  add() {
    const product = this.available();
    if (product) this.offers.push({sku: product.sku, price: 0, minimum: 1, days: 1});
  }
  edit(vendor?: Vendor, offers: Terms[] = []) {
    this.notice.set(''); this.error.set('');
    this.offers = structuredClone(offers);
    this.existing = offers.length;
    this.draft.set(vendor ? {...vendor} : {id: crypto.randomUUID(), name: '', email: '', phone: '', version: 0});
  }
  cancel() { this.draft.set(null); this.error.set(''); }
  async load() {
    this.error.set(''); this.busy.set(true);
    try { this.data.set(await this.api().directory()); }
    catch (e) { this.error.set((e as Error).message); }
    finally { this.busy.set(false); }
  }
  async save() {
    const vendor = this.draft();
    if (!vendor || this.busy()) return;
    this.busy.set(true); this.error.set('');
    try {
      const saved = await this.api().saveVendor(vendor, this.offers);
      this.notice.set(saved.name + ' gespeichert.');
      this.term = ''; this.cancel(); await this.load();
    } catch (e) { this.error.set((e as Error).message); }
    finally { this.busy.set(false); }
  }
}
