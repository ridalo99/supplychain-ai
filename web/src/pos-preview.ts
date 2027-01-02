import {ProposalQuestions} from './proposal-questions';
import { Api } from './api';
import { input } from '@angular/core';
import { Component, computed, signal } from '@angular/core';

const header = 'source;location;transaction_id;event_id;sku;quantity;unit_price;currency;timestamp';
const products = ['Espresso','Cappuccino','Latte','Tee','Kakao','Wasser','Apfelschorle','Orangensaft','Limonade','Filterkaffee','Croissant','Brezel','Muffin','Zimtschnecke','Bagel','Sandwich','Salat','Suppe','Quiche','Obstbecher'];
const prices = [220,360,390,270,340,210,310,350,330,260,230,180,320,290,460,540,690,590,520,380];
const sku = (i: number) => 'CAFE-' + String(i+1).padStart(2,'0');
export type Profile = 'cafe' | 'pizzeria';
const pizzas = ['Pizza Margherita', 'Pizza Salami', 'Pizza Funghi', 'Pizza Prosciutto'];
const pizzaSku = (index:number) => 'PIZZA-' + String(index + 1).padStart(2, '0');
const catalog = new Map([
  ...products.map((name,i) => [sku(i),name] as const),
  ...pizzas.map((name,i) => [pizzaSku(i),name] as const),
]);
export function pizzeriaSample() {
  const rows = Array.from({length:40}, (_,i) => [
    'POS1', i%2 ? 'Sued' : 'Nord', 'PIZ-BON-'+Math.floor(i/4),
    'PIZ-E-'+i, pizzaSku(Math.floor(i/2)%4), 1+Math.floor(i/8)%3,
    ['8.50','10.00','9.50','10.50'][Math.floor(i/2)%4], 'EUR',
    new Date(Date.UTC(2026,11,15,16,Math.floor(i/2)*5)).toISOString().replace('.000',''),
  ].join(';'));
  return [header,...rows].join('\n');
}
function sample() {
  const rows = Array.from({length:100},(_,i) => {
    const index = (i*7+Math.floor(i/20))%20;
    const time = new Date(Date.UTC(2026,11,14,7,Math.floor(i/2)*10)).toISOString().replace('.000','');
    return ['POS1',i%2?'Sued':'Nord','BON-'+(1000+i),'E'+(1000+i),sku(index),1+i%3,(prices[index]/100).toFixed(2),'EUR',time].join(';');
  });
  return [header,...rows,rows[0],rows[1].replace('E1001','E1101').replace('Sued','West'),
    rows[2].replace('E1002','E1102').replace(';3;',';0;')].join('\n');
}

export function preview(csv:string) {
  const lines=csv.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n');
  if(lines.shift()!==header || !lines.length || lines.length>2500)
    throw Error('Bitte verwende die Kopfzeile der Vorlage und 1 bis 2.500 Datenzeilen.');
  const sales:Sale[]=[];
  const seen=new Map<string,string>();
  const counts=new Map<string,number>();
  const items=new Set<string>();
  const issues:{line:number;id:string;reason:string}[]=[];
  let duplicates=0;
  lines.forEach((row,i)=>{
    const fields=row.split(';');
    const [source,location,transaction,id,product,quantity,price,currency,time]=fields;
    const key=[source,location,id].join(';');
    const reason=fields.length!==9 ? 'Genau neun Felder erwartet' :
      source!=='POS1' ? 'Unbekannte Kasse' :
      !['Nord','Sued'].includes(location) ? 'Unbekannte Filiale' :
      ![transaction,id].every(x=>/^[a-zA-Z0-9_-]{1,60}$/.test(x)) ? 'Bon- oder Ereignis-ID ungültig' :
      !catalog.has(product) ? 'Unbekannte Artikelnummer' :
      !/^[1-9]\d{0,4}$/.test(quantity) ? 'Menge muss zwischen 1 und 99.999 liegen' :
      !/^(0|[1-9]\d{0,5})\.\d{2}$/.test(price) || price==='0.00' ? 'Positiver Preis mit zwei Nachkommastellen erwartet' :
      currency!=='EUR' ? 'EUR erwartet' :
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(time) || !Number.isFinite(Date.parse(time)) ||
      new Date(time).toISOString()!==time.replace('Z','.000Z') ? 'UTC-Zeitstempel ungültig' :
      seen.has(key) ? (seen.get(key)===row?'Wiederholung':'ID-Konflikt bei abweichenden Daten') : '';
    if(reason){
      if(reason==='Wiederholung') duplicates++;
      issues.push({line:i+2,id:id?.slice(0,60)||'–',reason});
    } else {
      sales.push({location,day:time.slice(0,10),product,units:Number(quantity)});
      seen.set(key,row);
      counts.set(location,(counts.get(location)??0)+1);
      items.add(product);
    }
  });
  return {sales,total:lines.length,valid:seen.size,duplicates,errors:issues.length-duplicates,issues,
    north:counts.get('Nord')??0,south:counts.get('Sued')??0,products:items.size};
}

type Sale={location:string;day:string;product:string;units:number};
type Recipe = {id:string; name:string; unit:string; parts:{sku:string; amount:number}[]};
const cafeRecipes:Recipe[] = [
  {id:'coffee-beans',name:'Kaffeebohnen',unit:'g',parts:[{sku:'CAFE-01',amount:9},{sku:'CAFE-02',amount:18},{sku:'CAFE-03',amount:18},{sku:'CAFE-10',amount:12}]},
  {id:'milk',name:'Milch',unit:'ml',parts:[{sku:'CAFE-02',amount:150},{sku:'CAFE-03',amount:220},{sku:'CAFE-05',amount:200}]},
  {id:'croissants',name:'Croissants',unit:'Stk.',parts:[{sku:'CAFE-11',amount:1}]},
];
const pizzaParts = (amount:number) => pizzas.map((_,i)=>({sku:pizzaSku(i),amount}));
const pizzaRecipes:Recipe[] = [
  {id:'flour',name:'Mehl',unit:'g',parts:pizzaParts(250)},
  {id:'mozzarella',name:'Mozzarella',unit:'g',parts:pizzaParts(100)},
  {id:'tomato-sauce',name:'Tomatensauce',unit:'g',parts:pizzaParts(80)},
  {id:'salami',name:'Salami',unit:'g',parts:[{sku:'PIZZA-02',amount:40}]},
  {id:'mushrooms',name:'Champignons',unit:'g',parts:[{sku:'PIZZA-03',amount:60}]},
  {id:'ham',name:'Schinken',unit:'g',parts:[{sku:'PIZZA-04',amount:50}]},
];
const recipes:Record<Profile,Recipe[]>={cafe:cafeRecipes,pizzeria:pizzaRecipes};
const opening:Record<Profile,Record<string,number[]>>={
  cafe:{Nord:[100,2000,3],Sued:[150,1000,4]},
  pizzeria:{Nord:[2000,1000,1000,300,300,300],Sued:[1500,500,700,200,200,200]},
};
export function ingredientPlan(sales:Sale[], location:string, stock:number[], profile:Profile) {
  const local=sales.filter(s=>s.location===location);
  const day=local.reduce((last,s)=>s.day>last?s.day:last,'');
  const current=local.filter(s=>s.day===day);
  const units=new Map<string,number>();
  for(const entry of current) units.set(entry.product,(units.get(entry.product)??0)+entry.units);
  const selected=recipes[profile];
  const covered=new Set(selected.flatMap(recipe=>recipe.parts.map(part=>part.sku)));
  const unmapped=[...new Set(current.filter(s=>!covered.has(s.product)).map(s=>catalog.get(s.product)!))];
  const rows=selected.map((recipe,i)=>{
    const parts=recipe.parts.map(part=>{
      const sold=units.get(part.sku)??0;
      return {name:catalog.get(part.sku)!,sold,amount:part.amount,total:sold*part.amount};
    });
    const need=parts.reduce((sum,p)=>sum+p.total,0);
    return {...recipe,parts,need,order:Math.max(0,need-stock[i])};
  });
  return {day,rows,unmapped};
}
export function cafePlan(sales:Sale[], location:string, stock:number[]) {
  return ingredientPlan(sales,location,stock,'cafe');
}

@Component({
  selector:'sc-pos-preview',
  imports:[ProposalQuestions],
  styles:[`
    :host{display:block;min-width:0;margin-bottom:16px}
    .plan{border-top:1px solid var(--line);margin-top:20px;padding-top:18px}
    .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,235px),1fr));gap:12px}
    article{border:1px solid var(--line);border-radius:12px;padding:16px;min-width:0}
    article h3{margin:0 0 15px;font-size:1.04rem}
    article label,article .line{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:.9rem;margin:10px 0}
    article input{width:85px;min-width:0;padding:7px;border:1px solid #9bafbf;border-radius:6px;font:inherit}
    .order{background:var(--accent-soft);padding:12px;border-radius:8px;margin:12px 0;color:#09564f;font-size:.85rem}
    .order strong{display:block;font-size:1.5rem;margin-top:3px}
    article details{font-size:.87rem;line-height:1.6}article summary{color:var(--blue)}
    input[hidden]{display:none!important}
    .box{background:white;border:1px solid var(--line);border-radius:16px;padding:clamp(16px,3vw,26px);box-shadow:var(--shadow)}
    h2{margin:8px 0;font-size:1.28rem}p{color:var(--muted);line-height:1.5;margin:8px 0 16px}
    .tag{font-size:.75rem;font-weight:700;color:var(--blue);letter-spacing:.08em}
    .actions,.stats{display:flex;flex-wrap:wrap;align-items:center;gap:12px}
    .stats{margin:20px 0 10px}.stats div{flex:1 1 105px;background:var(--surface-soft);border-radius:10px;padding:12px;font-size:.86rem}
    b{display:block;font-size:1.45rem;color:var(--blue)}.bad{color:#a03920}
    a{color:var(--blue);font-weight:600}li{padding:7px;overflow-wrap:anywhere}
    ul{max-height:230px;overflow:auto;padding-left:22px}summary{cursor:pointer;font-weight:600}
  `],
  template:`
    <div class="box">
      <span class="tag">GASTRONOMIE · ZUTATENPLANUNG</span>
      <h2>Was braucht {{profile()==='pizzeria'?'die Pizzeria':'das Café'}} morgen?</h2>
      <p>Lade Kassenverkäufe hoch oder wähle ein Beispiel. Pizzaartikel aktivieren die Pizzeria-Rezepturen für Mehl, Käse, Sauce und Beläge. Die Mengen sind Demo-Rezepturen. Speichere den Vorschlag als Entwurf oder sende ihn direkt an den Einkauf. Die CSV bleibt im Browser.</p>
      <div class="actions">
        <button type="button" (click)="calculate()" [disabled]="loading() || !!error() || result()?.valid === 0">Zutatenbedarf berechnen</button>
        <button type="button" class="secondary" (click)="demo('cafe')">Café-Beispiel</button>
        <button type="button" class="secondary" (click)="demo('pizzeria')">Pizzeria-Beispiel</button>
        <button type="button" class="secondary" (click)="picker.click()">CSV auswählen</button>
        <input hidden #picker type="file" accept=".csv,text/csv" aria-label="Kassendaten CSV" (change)="upload(picker)">
        <a [href]="url()" [download]="profile()+'-verkaeufe.csv'">Beispieldatei herunterladen</a>
      </div>
      @if (show() && result(); as data) {
        <div class="plan">
          <div class="actions">
            @for (loc of ['Nord','Sued']; track loc) {
              <button type="button" [class.secondary]="location()!==loc" [attr.aria-pressed]="location()===loc"
                [disabled]="loc==='Nord' ? !data.north : !data.south" (click)="location.set(loc);stockInfo.set('')">Filiale {{loc==='Nord'?'Nord':'Süd'}}</button>
            }
          </div>
          @if (plan(); as plan) {
            <h2>{{profile()==='pizzeria'?'Pizzeria':'Café'}} {{location()==='Nord'?'Nord':'Süd'}} · Bestellvorschlag</h2>
            <p>{{filename()}} · Wir rechnen für den nächsten Tag mit denselben Verkäufen wie am {{plan.day}} (UTC).
              Nur gültige, eindeutige Zeilen zählen. Die Anfangsbestände sind Beispiele.</p>
            <button type="button" class="secondary" (click)="useInventory()">Filialbestand übernehmen</button>
            @if(stockInfo()){<p role="status">{{stockInfo()}}</p>}
            @if (plan.unmapped.length) {
              <p>Für folgende Artikel ist in diesem Zutatenplan noch kein Rezept hinterlegt: {{plan.unmapped.join(', ')}}.</p>
            }
            <div class="cards">
              @for (row of plan.rows; track row.name; let i=$index) {
                <article>
                  <h3>{{row.name}}</h3>
                  <div class="line">Bedarf <strong>{{row.need}} {{row.unit}}</strong></div>
                  <label>Auf Lager <span><input type="number" min="0" max="999999999" step="1" required
                    [attr.aria-label]="row.name+' auf Lager'" [value]="stock()[location()][i] < 0 ? null : stock()[location()][i]"
                    (input)="change(i,$event)"> {{row.unit}}</span></label>
                  <div class="order" aria-live="polite">Bestellen
                    @if (stock()[location()][i] >= 0) {
                      <strong>{{row.order}} {{row.unit}}</strong>
                      {{row.need}} − {{stock()[location()][i]}} = {{row.need-stock()[location()][i]}}
                      @if (row.need < stock()[location()][i]) { · Vorrat reicht }
                    } @else { <strong>Bestand prüfen</strong> }
                  </div>
                  <details [open]="i===1"><summary>Wie entsteht der Bedarf?</summary>
                    @for (part of row.parts; track part.name) {
                      <div>{{part.sold}} × {{part.name}} à {{part.amount}} {{row.unit}} = {{part.total}} {{row.unit}}</div>
                    }
                  </details>
                </article>
              }
            </div>
            <p>Der Einkauf erhält die {{plan.rows.length}} Zutatenpositionen zur Prüfung. Es wird keine Bestellung ausgelöst.</p>
            @if (sent()[key()]) {
              <p role="status">An Einkauf gesendet · {{sent()[key()].slice(0,8)}} · Unter „Vorgänge“ als approver prüfen.</p>
            } @else {
              @if (!draftIds()[key()]) {
                <button type="button" class="secondary" [disabled]="sending() || !validStock()" (click)="send(true)">Entwurf speichern und KI-Assistent öffnen</button>
              } @else {
                <p role="status">Entwurf gespeichert · Unter „Vorgänge“ abrufbar. Noch nicht an den Einkauf gesendet.</p>
              }
              <button type="button" [disabled]="sending() || !canSend()" (click)="send()">An Einkauf senden</button>
              @if (!canSend()) { <p>Prüfe die Bestände. Mindestens eine Position muss einen offenen Bedarf haben.</p> }
            }
            @if (sent()[key()] || draftIds()[key()]; as id) {
              <details [open]="!!draftIds()[key()]"><summary>KI-Assistent</summary>
                <sc-proposal-questions [api]="api()" [orderId]="id" [food]="true" [nemotronAvailable]="nemotronAvailable()" />
              </details>
            }
            @if (sendError()) { <p role="alert">{{sendError()}}</p> }
            <button type="button" class="secondary" (click)="reset()">Beispielbestände zurücksetzen</button>
          }
        </div>
      }
      @if (error()) { <p class="bad" role="alert">{{error()}}</p> }
      @if (result(); as r) {
        <div aria-live="polite">
          <div class="stats">
            <div><b>{{r.total}}</b>Zeilen</div><div><b>{{r.valid}}</b>Gültig</div>
            <div><b>{{r.duplicates}}</b>Doppelt</div><div><b [class.bad]="r.errors">{{r.errors}}</b>Fehlerhaft</div>
          </div>
          <p>{{filename()}} · Nord {{r.north}} · Süd {{r.south}} · {{r.products}} verschiedene Artikel</p>
        </div>
        @if (r.issues.length) {
          <details [open]="!show()"><summary>Auffällige Zeilen ({{r.issues.length}})</summary>
            <ul>@for (issue of r.issues; track issue.line) {
              <li>Zeile {{issue.line}} · {{issue.id}} — {{issue.reason}}</li>
            }</ul>
          </details>
        } @else { <p>Alle Zeilen sind gültig und eindeutig.</p> }
      }
    </div>`
})
export class PosPreview {
  readonly api=input.required<Api>();
  readonly nemotronAvailable=input(false);
  readonly draftIds=signal<Record<string,string>>({});
  readonly stockInfo=signal('');
  async useInventory(){
    const loc=this.location(), profile=this.profile();
    try{
      const items=await this.api().ingredients(loc);
      if(loc!==this.location()||profile!==this.profile())return;
      const counts=this.plan().rows.map(row=>items.find(m=>m.sku===row.id && m.unit===row.unit)?.quantity??-1);
      this.stock.update(s=>({...s,[loc]:counts}));
      this.stockInfo.set(counts.includes(-1)?'Fehlende Bestände bitte ergänzen.':'Bestände aus dem Lager übernommen.');
    }catch{this.stockInfo.set('Filialbestand nicht verfügbar.');}
  }
  readonly validStock=computed(()=>this.draft().stock.every(n=>Number.isInteger(n) && n>=0 && n<=999999999));
  readonly sending=signal(false);
  readonly sendError=signal('');
  readonly sent=signal<Record<string,string>>({});
  private ids=new Map<string,string>();
  readonly profile=signal<Profile>('cafe');
  readonly draft=computed(()=>({ingredients:this.plan().rows.map(r=>({id:r.id,name:r.name,unit:r.unit})),location:this.location(),day:this.plan().day,need:this.plan().rows.map(r=>r.need),stock:this.stock()[this.location()]}));
  readonly key=computed(()=>JSON.stringify(this.draft()));
  readonly canSend=computed(()=>this.draft().stock.every(n=>n>=0) && this.plan().rows.some(r=>r.order>0));
  async send(saveDraft=false){
    if(!this.validStock() || (!saveDraft && !this.canSend()) || this.sending()) return;
    const key=this.key();
    const id=this.ids.get(key)??crypto.randomUUID();
    this.ids.set(key,id);
    this.sending.set(true); this.sendError.set('');
    try {
      await this.api().cafeSend(id,this.draft(),saveDraft);
      (saveDraft?this.draftIds:this.sent).update(prev=>({...prev,[key]:id}));
    } catch {this.sendError.set('Übergabe nicht bestätigt. Bitte erneut versuchen.');}
    finally {this.sending.set(false);}
  }

  readonly result=signal<ReturnType<typeof preview>|null>(null);
  readonly show=signal(false);
  readonly loading=signal(false);
  readonly location=signal('Nord');
  readonly stock=signal(opening.cafe);
  readonly plan=computed(()=>ingredientPlan(this.result()?.sales??[],this.location(),this.stock()[this.location()],this.profile()));
  reset(){this.stockInfo.set('');this.stock.set({...opening[this.profile()]});}
  change(i:number,event:Event){
    const input=event.target as HTMLInputElement;
    const value=input.validity.valid ? input.valueAsNumber : -1;
    const loc=this.location();
    this.stock.update(s=>({...s,[loc]:s[loc].map((n,j)=>i===j?value:n)}));
  }
  calculate(){
    if(!this.result()) this.demo(this.profile());
    if(!this.result()?.valid) return;
    this.location.set(this.result()?.north?'Nord':'Sued');
    this.show.set(true);
  }
  readonly error=signal('');
  readonly filename=signal('');
  private readonly samples:Record<Profile,string>={cafe:sample(),pizzeria:pizzeriaSample()};
  private readonly urls:Record<Profile,string>={
    cafe:URL.createObjectURL(new Blob([this.samples.cafe],{type:'text/csv;charset=utf-8'})),
    pizzeria:URL.createObjectURL(new Blob([this.samples.pizzeria],{type:'text/csv;charset=utf-8'})),
  };
  readonly url=computed(()=>this.urls[this.profile()]);
  private revision=0;
  ngOnDestroy(){ Object.values(this.urls).forEach(url=>URL.revokeObjectURL(url)); }
  demo(profile:Profile='cafe'){
    this.profile.set(profile); this.show.set(false); this.loading.set(false); this.reset();
    this.revision++; this.error.set(''); this.filename.set(profile==='cafe'?'Café-Beispiel':'Pizzeria-Beispiel');
    this.result.set(preview(this.samples[profile]));
  }
  async upload(input:HTMLInputElement){
    const file=input.files?.[0];
    if(!file) return;
    this.show.set(false); this.loading.set(true); this.reset();
    input.value='';
    const revision=++this.revision;
    this.result.set(null); this.error.set('');
    try {
      if(file.size>512*1024) throw Error('Die Datei darf höchstens 512 KiB groß sein.');
      const text=await file.text();
      if(revision!==this.revision) return;
      const result=preview(text);
      this.profile.set(result.sales.some(s=>s.product.startsWith('PIZZA-'))?'pizzeria':'cafe');
      this.reset(); this.filename.set(file.name); this.result.set(result);
    } catch(e){ if(revision===this.revision) this.error.set(e instanceof Error?e.message:'Datei nicht lesbar'); } finally { if(revision===this.revision) this.loading.set(false); }
  }
}
