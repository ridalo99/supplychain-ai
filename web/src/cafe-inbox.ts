import {Component, input, signal, effect, output} from '@angular/core';
import {Api, CafeReview} from './api';

@Component({
 selector:'sc-cafe-inbox',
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
     @if (!open().length) {
       <p>Keine offenen Gastronomie-Vorschläge. Die Disposition muss im Absatzimport „Zutatenbedarf berechnen“ und anschließend „An Einkauf senden“ wählen.</p>
     } @else {
       <p>{{open().length}} offen · Die Entscheidung wird lokal gespeichert. Es erfolgt kein Versand an Lieferanten.</p>
     }
     @for (r of open(); track r.id) {
       <article>
        <h3>Gastronomie {{r.payload.location==='Nord'?'Nord':'Süd'}} · {{r.id.slice(0,8)}}</h3>
        <small>Verkaufstag {{r.payload.day}} · Eingereicht von {{r.submitted_by}}</small>
        <div class="lines">
          @for (item of lines(r); track item.id; let i=$index) {
            <div>{{item.name}}<strong>{{amount(r,i)}} {{item.unit}}</strong>
            <small>Bedarf {{r.payload.need[i]}} · Bestand {{r.payload.stock[i]}}</small></div>
          }
        </div>
        @if (approval()) {
          <button type="button" [disabled]="busy()" (click)="decide(r,'APPROVED')">Gastronomie-Vorschlag freigeben</button>
          <button type="button" class="secondary" [disabled]="busy()" (click)="decide(r,'REJECTED')">Gastronomie-Vorschlag ablehnen</button>
        } @else {<strong>Wartet auf Einkauf</strong>}
       </article>
     }
     @if (closed().length) {
       <details><summary>Entschiedene Gastronomie-Vorschläge ({{closed().length}})</summary>
       @for (r of closed(); track r.id) {
         <p>Gastronomie {{r.payload.location==='Nord'?'Nord':'Süd'}} · {{r.id.slice(0,8)}} · {{r.decision==='APPROVED'?'Freigegeben':'Abgelehnt'}} von {{r.decided_by}}</p>
       }
       </details>
     }
   }
 </section>`
})
export class CafeInbox {
 readonly api=input.required<Api>();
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
     this.approved.emit(rows.filter(r=>r.decision==="APPROVED"));
     this.open.set(rows.filter(r=>!r.decision));this.closed.set(rows.filter(r=>r.decision));this.loaded.set(true);
   }catch{this.error.set('Gastronomie-Vorschläge konnten nicht geladen werden. Bitte neu laden.');}
   finally{if(current===this.generation)this.busy.set(false);}
 }
 async decide(r:CafeReview,decision:'APPROVED'|'REJECTED'){
   if(this.busy()||!this.approval())return;
   this.busy.set(true);
   try{await this.api().cafeDecide(r.id,decision);this.note.set(r.id.slice(0,8)+(decision==='APPROVED'?' freigegeben.':' abgelehnt.'));}
   catch{this.note.set('Entscheidung nicht bestätigt. Bitte prüfe den aktuellen Status.');}
   await this.load();
 }
}
