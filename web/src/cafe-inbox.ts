import {ProposalQuestions} from './proposal-questions';
import {Component, input, computed, signal, effect, output} from '@angular/core';
import {Api, CafeReview} from './api';

@Component({
 selector:'sc-cafe-inbox',
 imports:[ProposalQuestions],
 styles:[`
 :host{display:block;margin:0 0 24px}.bar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px}
 h2,h3{margin:0}p,summary{color:var(--muted);line-height:1.55}summary{cursor:pointer;padding:12px 0}
 article{padding:16px 0;border-top:1px solid var(--line)}.lines{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:10px;margin:12px 0}
 .lines div{padding:14px;background:var(--surface-soft);border-radius:10px}
 strong{display:block;font-size:1.2rem;color:var(--blue);margin:6px 0}
 small{color:var(--muted)}button{margin:4px 8px 4px 0}
 `],
 template:`
 <section class="panel" aria-label="Gastronomie-Einkauf">
   <div class="bar"><h2>Gastronomie · {{approval()?'Freigaben':'Meine Vorschläge'}}</h2>
   <button type="button" class="secondary" [disabled]="busy()" (click)="load()">Gastronomie neu laden</button></div>
   @if (error()) {<p role="alert">{{error()}}</p>}
   @if (note()) {<p role="status">{{note()}}</p>}
   @if (!loaded() && !error()) {<p>Vorschläge werden geladen …</p>}
   @if (loaded()) {
     @if (orders().length) {
       <section aria-label="Gastronomie-Zustellungen">
         <h3>Freigegebene Bestellungen ({{orders().length}})</h3>
         <p>Lokal freigegeben · Noch kein automatischer Versand an Lieferanten</p>
         @for (r of orders(); track r.id) {
           <details [open]="latest() === r.id">
             <summary>{{title(r)}} · {{r.payload.day}} · {{r.id.slice(0,8)}} · Freigegeben · KI-Assistent</summary>
             <p>Freigabe durch {{r.decided_by}}</p>
             @if (r.erp_reference) {
               <p role="status">ERPNext-Entwurf · <strong>{{r.erp_reference}}</strong></p>
             } @else if (erpNext() && approval()) {
               <p>Nur Fehlmengen werden als Entwurf beim konfigurierten Gastronomie-Lieferanten angelegt. Preise und Termine in ERPNext prüfen.</p>
               <button type="button" [disabled]="busy()" (click)="transfer(r)">An ERPNext übergeben</button>
             }
             <strong>Bestellliste für {{title(r)}}</strong>
             <ul>
               @for (item of lines(r); track item.id; let i=$index) {
                 @if (amount(r,i)>0) {<li>{{item.name}} · {{amount(r,i)}} {{item.unit}}</li>}
               }
             </ul>
             <p>Vergleiche die Mengen mit den Packungsgrößen und bestätige Preis und Liefertermin beim Anbieter. Prüfe bei Ankunft die Mengen gegen die Liste.</p>
             <sc-proposal-questions [api]="api()" [orderId]="r.id" [food]="true" [approvedFood]="true" [nemotronAvailable]="nemotronAvailable()" (openDirectory)="openDirectory.emit($event)" />
           </details>
         }
       </section>
     }
     @for (r of drafts(); track r.id) {
       <article>
        <h3>{{title(r)}} · Entwurf · {{r.id.slice(0,8)}}</h3>
        <p>{{r.payload.day}} · Nur für die Disposition sichtbar</p>
        <p>{{summary(r)}}</p>
        <button type="button" [disabled]="busy() || !needed(r)" (click)="submit(r)">An Einkauf senden</button>
        <details><summary>KI-Assistent</summary>
          <sc-proposal-questions [api]="api()" [orderId]="r.id" [food]="true" [nemotronAvailable]="nemotronAvailable()" />
        </details>
       </article>
     }
     @if (!open().length && !drafts().length) {
       <p>Keine offenen Gastronomie-Vorschläge. Die Disposition muss im Absatzimport „Zutatenbedarf berechnen“ und anschließend „An Einkauf senden“ wählen.</p>
     } @else {
       <p>{{open().length}} offen · Die Entscheidung wird lokal gespeichert. Es erfolgt kein Versand an Lieferanten.</p>
     }
     @for (r of open(); track r.id) {
       <article>
        <h3>{{title(r)}} · {{r.id.slice(0,8)}}</h3>
        <small>Verkaufstag {{r.payload.day}} · Eingereicht von {{r.submitted_by}}</small>
        <div class="lines">
          @for (item of lines(r); track item.id; let i=$index) {
            <div>{{item.name}}<strong>{{amount(r,i)}} {{item.unit}}</strong>
            <small>Bedarf {{r.payload.need[i]}} · Bestand {{r.payload.stock[i]}}</small></div>
          }
        </div>
        <details><summary>KI-Assistent</summary>
          <sc-proposal-questions [api]="api()" [orderId]="r.id" [food]="true" [nemotronAvailable]="nemotronAvailable()" (openDirectory)="openDirectory.emit($event)" />
        </details>
        @if (approval()) {
          <button type="button" [disabled]="busy()" (click)="decide(r,'APPROVED')">Gastronomie-Vorschlag freigeben</button>
          <button type="button" class="secondary" [disabled]="busy()" (click)="decide(r,'REJECTED')">Gastronomie-Vorschlag ablehnen</button>
        } @else {<strong>Wartet auf Einkauf</strong>}
       </article>
     }
     @if (closed().length) {
       <h3>Abgelehnte Gastronomie-Vorschläge ({{closed().length}})</h3>
       @for (r of closed(); track r.id) {
         <details>
           <summary>{{title(r)}} · {{r.id.slice(0,8)}} · Abgelehnt · KI-Assistent</summary>
           <p>{{r.payload.day}} · Entscheidung durch {{r.decided_by}}</p>
           <p>{{summary(r)}}</p>
           <sc-proposal-questions [api]="api()" [orderId]="r.id" [food]="true" [nemotronAvailable]="nemotronAvailable()" (openDirectory)="openDirectory.emit($event)" />
         </details>
       }
     }
   }
 </section>`
})
export class CafeInbox {
 readonly api=input.required<Api>();
 readonly nemotronAvailable=input(false);
 readonly openDirectory=output<MouseEvent>();
 readonly drafts=signal<CafeReview[]>([]);
 title(r:CafeReview){return (this.lines(r).some(x=>x.id==='flour')?'Pizzeria':'Café')+' '+(r.payload.location==='Nord'?'Nord':'Süd');}
 summary(r:CafeReview){return this.lines(r).map((item,i)=>item.name+' '+this.amount(r,i)+' '+item.unit).join(' · ');}
 needed(r:CafeReview){return r.payload.need.some((n,i)=>n>r.payload.stock[i]);}
 async submit(r:CafeReview){
   this.busy.set(true);
   try {await this.api().cafeSend(r.id,r.payload); this.note.set('An Einkauf gesendet.');}
   catch {this.note.set('Übergabe nicht bestätigt. Bitte Status prüfen.');}
   await this.load();
 }
 readonly approval=input.required<boolean>();
 readonly version=input.required<number>();
 readonly approved=output<CafeReview[]>();
 readonly legacyIngredients=[
   {id:'coffee-beans',name:'Kaffeebohnen',unit:'g'},
   {id:'milk',name:'Milch',unit:'ml'},
   {id:'croissants',name:'Croissants',unit:'Stk.'},
 ];
 lines(r:CafeReview){return r.payload.ingredients??this.legacyIngredients;}
 readonly busy=signal(false);
 readonly error=signal('');
 readonly note=signal('');
 readonly loaded=signal(false);
 readonly open=signal<CafeReview[]>([]);
 readonly erpNext=input(false);
 async transfer(r:CafeReview){
   if(this.busy()||!this.approval()||!this.erpNext()||r.erp_reference)return;
   this.busy.set(true);this.error.set('');this.note.set('');
   try{
     const result=await this.api().exportFood(r.id);
     this.confirmed.update(rows=>rows.map(x=>x.id===r.id?{...x,erp_reference:result.reference}:x));
     this.note.set('ERPNext-Entwurf bestätigt · '+result.reference);
   }catch{this.error.set('Keine Bestätigung von ERPNext. Zuordnung und Entwurfsstatus prüfen. Eine Wiederholung nutzt dieselbe Vorgangs-ID.');}
   finally{this.busy.set(false);}
 }
 readonly latest=signal('');
 readonly filter=input('');
 readonly confirmed=signal<CafeReview[]>([]);
 readonly orders=computed(()=>this.confirmed().filter(r=>
   [this.title(r), r.id, r.payload.day, r.payload.location, ...this.lines(r).map(i=>i.name)]
     .join(' ').toLowerCase().includes(this.filter().trim().toLowerCase()))
   .sort((a,b)=>Number(b.id===this.latest())-Number(a.id===this.latest())));
 readonly closed=signal<CafeReview[]>([]);
 constructor(){effect(()=>{this.version(); void this.load();});}
 amount(r:CafeReview,i:number){return Math.max(0,r.payload.need[i]-r.payload.stock[i]);}
 private generation=0;
 async load(){
   const current=++this.generation;
   this.busy.set(true); this.error.set('');
   try{
     const rows=await this.api().cafeList();
     if(current!==this.generation)return;
     this.confirmed.set(rows.filter(r=>r.decision==="APPROVED"));this.approved.emit(this.confirmed());
     this.drafts.set(rows.filter(r=>r.draft));this.open.set(rows.filter(r=>!r.draft && !r.decision));this.closed.set(rows.filter(r=>r.decision==="REJECTED"));this.loaded.set(true);
   }catch{this.error.set('Gastronomie-Vorschläge konnten nicht geladen werden. Bitte neu laden.');}
   finally{if(current===this.generation)this.busy.set(false);}
 }
 async decide(r:CafeReview,decision:'APPROVED'|'REJECTED'){
   if(this.busy()||!this.approval())return;
   this.busy.set(true);
   try{await this.api().cafeDecide(r.id,decision);if(decision==="APPROVED")this.latest.set(r.id);this.note.set(r.id.slice(0,8)+(decision==='APPROVED'?' freigegeben.':' abgelehnt.'));}
   catch{this.note.set('Entscheidung nicht bestätigt. Bitte prüfe den aktuellen Status.');}
   await this.load();
 }
}
