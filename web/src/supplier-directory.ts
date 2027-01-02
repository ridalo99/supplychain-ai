import { Component, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {parseQuote,ranking} from './quotes';
import { Api, Hit, Directory, Terms, Vendor } from './api';

@Component({
  selector: 'sc-directory',
  imports: [FormsModule],
  styles: [`
    .row {display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:12px 0}
    article {border-top:1px solid var(--line);overflow-wrap:anywhere}
    .fields {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr));gap:12px;margin:12px 0}
    textarea{width:100%;min-height:96px}summary{cursor:pointer;padding:12px 0;font-weight:600}details{margin:12px 0}details p{overflow-wrap:anywhere}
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
            <label>Zuverlässigkeit in % (optional, manuell)<input type="number" min="0" max="100" step="1" name="reliability" [(ngModel)]="vendor.reliability"></label>
            <label>Telefon<input type="tel" name="phone" maxlength="50" [(ngModel)]="vendor.phone"></label>
          </div>
          <h3>Artikelkonditionen</h3>
          <p class="muted">Optional für den Angebotsvergleich. Bestehende Bestellungen bleiben unverändert.</p>
          @for (offer of offers; track offer; let i = $index) {
            <div class="fields">
              <label>Artikel<select required [name]="'sku'+i" [ngModel]="offer.sku" (ngModelChange)="changeProduct(offer,$event)" [disabled]="i < existing">
                @for (product of data()?.products; track product.sku) {
                  <option [disabled]="used(product.sku,offer)" [value]="product.sku">{{product.profile}} · {{product.name}} ({{product.unit}}) · {{product.sku}}</option>
                }
              </select></label>
              <label>{{unit(offer.sku)==='Stk.'?'Stückpreis netto (€)':'Nettopreis (€) je '+unit(offer.sku)}}<input type="number" step="0.01" min="0.01" max="99999999.99" required [name]="'price'+i" [(ngModel)]="offer.price"></label>
              <label>Mindestmenge ({{unit(offer.sku)}})<input type="number" min="1" max="2147483647" required [name]="'qty'+i" [(ngModel)]="offer.minimum"></label>
              <label>Lieferzeit (Tage)<input type="number" min="1" max="365" required [name]="'days'+i" [(ngModel)]="offer.days"></label>
              <details>
                <summary>Angebot auswerten</summary>
                <label>Angebotstext<textarea #quote [value]="sourceText" placeholder="4,50 EUR/kg netto, ab 5 kg, Lieferzeit 3 Tage"></textarea></label>
                <button type="button" class="secondary" (click)="readQuote(quote.value,offer)">Werte übernehmen</button>
                <p>Nur eindeutige Einzelpreise je {{unit(offer.sku)}} verwenden. Nettopreis, Menge und Lieferzeit vor dem Speichern prüfen.</p>
                @if(quoteNote.get(offer)){<p role="status">{{quoteNote.get(offer)}}</p>}
              </details>
              @if (i >= existing) { <button type="button" class="secondary" (click)="offers.splice(i,1)">Zeile entfernen</button> }
            </div>
          }
          @if (available()) { <button type="button" class="secondary" (click)="add()">Artikel hinzufügen</button> }
          <p>Auch Zutaten für Café und Pizzeria sind auswählbar. Preise gelten je kg, Liter oder Stück.</p>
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
          @if(data()?.searchEnabled){
            <button type="button" [disabled]="!product.trim()||searching()" (click)="online()">{{searching()?'Suche läuft …':'Kostenlos mit Tavily suchen'}}</button>
            <p>Tavily erhält Produkt und Ort. Die kostenlose Suche hat ein Nutzungslimit und benötigt kein Konto.</p>
            @if(searchNote()){<p role="status">{{searchNote()}}</p>}
            @for(hit of hits();track $index){
              <p><a [href]="hit.url" target="_blank" rel="noopener noreferrer">{{hit.title}} ↗</a></p>
              <p>{{hit.snippet}}</p>
              <button type="button" class="secondary" (click)="fromHit(hit)">Treffer als Angebot prüfen</button>
            }
          } @else {<p class="muted">Direktsuche ohne API-Schlüssel über den Weblink. Die Suche in der App ist derzeit deaktiviert.</p>}
          <h3>Recherchierte Anbieter</h3>
          <p class="muted">Vorauswahl für Deutschland. Liefergebiet, Preise und Verfügbarkeit beim Anbieter prüfen.</p>
          @for(source of matches();track source.url){
            <div class="row"><div><a [href]="source.url" target="_blank" rel="noopener noreferrer">{{source.name}} ↗</a>
              <p>{{source.label}}</p></div>
              <button type="button" class="secondary" [disabled]="busy() || !data()" (click)="prepare(source.name)">Als Lieferant vorbereiten</button>
            </div>
          } @empty {<p>Kein passender Eintrag in der Vorauswahl. Nutze die Websuche.</p>}
        </details>
        <details>
          <summary>Angebote vergleichen und Anfrage erstellen</summary>
          <div class="fields">
            <label>Material<select [(ngModel)]="selected">
              @for(p of data()?.products; track p.sku){<option [value]="p.sku">{{p.profile}} · {{p.name}} ({{p.unit}})</option>}
            </select></label>
            <label>Bedarf ({{unit(selected)}})<input type="number" min="1" max="1000000" step="1" [(ngModel)]="amount"></label>
            <label>Lieferfrist in Tagen<input type="number" min="1" max="365" [(ngModel)]="deadline"></label>
          </div>
          @if(valid()){
            <p>Fristgerechte Angebote zuerst. Bewertung nach Nettosumme inklusive Mindestmenge (50 %), Lieferzeit (30 %) und manueller Zuverlässigkeit (20 %). Fehlt eine Bewertung, zählen nur Preis und Zeit im Verhältnis 5 zu 3.</p>
            @for(row of compare();track row.supplier.id){
              <div class="row"><div><strong>{{row.supplier.name}} · {{row.score}}/100</strong>
                <p>{{row.qty}} {{unit(selected)}} · {{money(row.total)}} € netto · {{row.days}} Tage · {{row.late?'zu spät':'fristgerecht'}}</p>
                <small>{{row.reliable?'Zuverlässigkeit '+row.supplier.reliability+' %':'Ohne Zuverlässigkeitswertung'}}</small></div>
              </div>
            } @empty {<p>Für dieses Material ist noch kein Angebot gespeichert.</p>}
            <label>Anfrageentwurf zum Kopieren<textarea readonly [value]="inquiry()"></textarea></label>
            <p>Kein automatischer Versand.</p>
          } @else {<p>Bitte ganze positive Mengen und eine Lieferfrist bis 365 Tage eingeben.</p>}
        </details>
        <label>Lieferanten suchen<input type="search" [(ngModel)]="term" placeholder="Firma oder Artikelnummer"></label>
        @for (entry of filtered(); track entry.supplier.id) {
          <article class="row"><div><strong>{{entry.supplier.name}}</strong>
            <p>{{entry.supplier.email}} {{entry.supplier.phone}}</p>
            @for (item of entry.offers; track item.sku) {
              <p class="muted">{{label(item.sku)}} · {{item.sku}} · {{money(item.price)}} € netto je {{unit(item.sku)}} · ab {{item.minimum}} {{unit(item.sku)}} · {{item.days}} Tage</p>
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
  selected='coffee-beans';
  amount=1;
  deadline=7;
  sourceText='';
  quoteNote=new Map<Terms,string>();
  hits=signal<Hit[]>([]);
  searching=signal(false);
  searchNote=signal('');
  unit(sku:string){return this.data()?.products.find(p=>p.sku===sku)?.unit??'Stk.';}
  label(sku:string){return this.data()?.products.find(p=>p.sku===sku)?.name??sku;}
  money(n:number){return n.toFixed(2).replace('.',',');}
  valid(){return Number.isInteger(this.amount)&&this.amount>0&&this.amount<=1000000&&Number.isInteger(this.deadline)&&this.deadline>0&&this.deadline<=365;}
  compare(){return ranking(this.data(),this.selected,this.amount,this.deadline);}
  inquiry(){return `Guten Tag,\n\nbitte senden Sie uns ein Angebot für ${this.amount} ${this.unit(this.selected)} ${this.label(this.selected)}. Gewünschte Lieferfrist ab Bestellung: ${this.deadline} Tage. Bitte nennen Sie Nettopreis je ${this.unit(this.selected)}, Mindestmenge, Versandkosten, Liefertermin und Angebotsgültigkeit.\n\nVielen Dank und freundliche Grüße`;}
  readQuote(text:string,o:Terms){
    const fields=parseQuote(text,this.unit(o.sku));
    const found=[];
    if(fields.price!=null){o.price=fields.price;found.push('Preis');}
    if(fields.minimum!=null){o.minimum=fields.minimum;found.push('Mindestmenge');}
    if(fields.days!=null){o.days=fields.days;found.push('Lieferzeit');}
    this.quoteNote.set(o,found.length?'Erkannt: '+found.join(', ')+'. Andere Felder bleiben unverändert.':'Keine passenden Werte erkannt.');
  }
  async online(){
    this.searching.set(true);this.hits.set([]);this.searchNote.set('');
    try{
      const data=await this.api().searchSuppliers([this.product.trim(),'Lieferant Großhandel',this.place.trim()].join(' ').trim());
      this.hits.set(data);this.searchNote.set(data.length?'Suchtreffer prüfen. Preise können veraltet sein.':'Keine Webtreffer.');
    }catch(e){this.searchNote.set((e as Error).message);}
    finally{this.searching.set(false);}
  }
  fromHit(hit:Hit){
    this.edit();this.sourceText=hit.snippet;
    this.draft.update(d=>d?{...d,name:new URL(hit.url).hostname.slice(0,100)}:null);
    this.add();
  }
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
      || e.offers.some(o => o.sku.toLowerCase().includes(q)||this.label(o.sku).toLowerCase().includes(q))) ?? [];
  }
  used(sku:string,offer:Terms){return this.offers.some(o=>o!==offer&&o.sku===sku);}
  changeProduct(offer:Terms,sku:string){
    if(offer.sku===sku)return;
    Object.assign(offer,{sku,price:0,minimum:1,days:1});
    this.quoteNote.delete(offer);
  }
  available() { return this.data()?.products.find(p => !this.offers.some(o => o.sku === p.sku)); }
  add() {
    const product = this.data()?.products.find(p=>p.name.toLowerCase()===this.product.trim().toLowerCase()&&!this.offers.some(o=>o.sku===p.sku))??this.available();
    if (product) this.offers.push({sku: product.sku, price: 0, minimum: 1, days: 1});
  }
  edit(vendor?: Vendor, offers: Terms[] = []) {
    this.notice.set(''); this.error.set('');
    this.sourceText='';this.quoteNote.clear();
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
