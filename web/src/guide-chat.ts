import {Component, input, output, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Api, ChatTurn, Candidate, Risk} from './api';

@Component({
 selector:'sc-guide-chat',
 imports:[FormsModule],
 styles:[`
 :host{position:fixed;right:16px;bottom:max(16px,env(safe-area-inset-bottom));z-index:30}
 .toggle{border-radius:28px;box-shadow:0 4px 18px #162c5030}
 section{display:flex;flex-direction:column;gap:12px;width:min(380px,calc(100vw - 32px));max-height:calc(100dvh - 40px);padding:16px;background:white;border:1px solid var(--line);border-radius:18px;box-shadow:0 12px 50px #19344f35;overflow:auto}
 .row{display:flex;align-items:center;justify-content:space-between;gap:8px}
 .log{overflow:auto;min-height:70px;max-height:45dvh;overflow-wrap:anywhere;white-space:pre-line}
 p{line-height:1.45;margin:6px 0 12px}
 small{color:var(--muted)}
 .mine{margin-left:20px;background:var(--surface-soft);border-radius:12px;padding:10px}
 button{padding:8px 12px}input{min-width:0}input[type=checkbox]{width:auto}
 `],
 template:`
 @if (!open()) {
   <button class="toggle" type="button" (click)="open.set(true)">✦ KI-Chat @if(risks().length){ · {{risks().length}} Warnung{{risks().length===1?'':'en'}} }</button>
 } @else {
   <section aria-label="KI-Chat" (keydown.escape)="open.set(false)">
     <div class="row"><strong>KI-Chat · {{names[page()]}}</strong>
       <button class="secondary" type="button" (click)="open.set(false)">Schließen</button></div>
     <div class="log" role="log" #log>
       @if (riskError()) {<small>Risikoprüfung nicht verfügbar</small>}
       @if (risks().length) {
         <details [open]="!turns().length">
           <summary>Bestands- und Lieferwarnungen ({{risks().length}})</summary>
           @for(r of risks();track r.sku){
             <p><strong>{{r.sku}}</strong> · {{r.available}} frei · Sicherheitsbestand {{r.safety}} · {{r.late}} Stück überfällig<br>{{r.advice}}</p>
             <button class="secondary" type="button" [disabled]="busy()" (click)="send(log,'Bestand und Prognose für '+r.sku+' prüfen')">Artikel prüfen</button>
           }
         </details>
       }
       @if (!turns().length) {
         <p>Wie kann ich dir helfen? Ich kann Bestände prüfen und je nach Rolle Bestellvorschläge, Zutaten und Angebote vergleichen.</p>
         <button class="secondary" type="button" [disabled]="busy()" (click)="send(log,'Was kann ich hier mit meiner Rolle machen?')">Was kann ich hier tun?</button>
         @for(prompt of prompts();track prompt){
           <button class="secondary" type="button" [disabled]="busy()" (click)="send(log,prompt)">{{prompt}}</button>
         }
       }
       @for(t of turns(); track $index){
         <p class="mine">{{t.question}}</p><small>{{t.mode}} · {{t.area}}</small>@if(t.tools?.length){<p><small>{{labels(t.tools)}}</small></p>}<p>{{t.answer}}</p>
         @for(c of t.candidates;track c.id){
           <p>{{c.sku}} · Import {{c.date}} · {{c.id.slice(0,8)}}</p>
           @if(c.calculate){
             <button class="secondary" type="button" [disabled]="busy()" (click)="calculate(c)">Vorschlag für Einkauf berechnen</button>
           } @else {
             <a [href]="'?vorgang='+c.id" (click)="review.emit({event:$event,id:c.id});open.set(false)">Vorgang prüfen →</a>
           }
         }
         @if(t.candidates?.length){<small>Die Freigabe erfolgt separat im Einkauf.</small>}@if(t.analysis){<strong>KI-Einschätzung</strong><p>{{t.analysis}}</p>}
       }
       @if (busy()) {<p>{{pending}} · Antwort wird erstellt …</p>}
     </div>
     @if (supplierLink()) {
       <a [href]="supplierLink()" (click)="directory.emit($event); open.set(false)">Lieferanten im Internet finden →</a>
     }
     @if (error()) {<small role="alert">{{error()}}</small>}
     @if (cloudAvailable()) {
       <label><input type="checkbox" [(ngModel)]="cloud" [disabled]="busy() || !!turns().length"> NVIDIA verwenden</label>
       @if(cloud){<small>Frage, Rolle, Bereich, Gesprächskontext und abgerufene Betriebsdaten (auch Preise und Bestände) können an NVIDIA gehen. Keine vertraulichen Daten eingeben.</small>}
     }
     <form (ngSubmit)="send(log)">
       <div class="row"><input aria-label="Frage im KI-Chat" name="question" placeholder="Frag mich etwas …" maxlength="500" [(ngModel)]="question" [disabled]="busy()">
       <button [disabled]="busy() || !question.trim()">Senden</button></div>
     </form>
     @if(notice()){<small role="status">{{notice()}}</small>}
     <details>
       <summary>Gespräch speichern oder laden</summary>
       <small>Die letzten drei Fragen und Antworten (je bis zu 900 Zeichen) werden für dieses Konto gespeichert. Bei geteilten Demokonten können andere Nutzer sie lesen. Laden ersetzt den aktuellen Chat und deaktiviert NVIDIA.</small>
       <div><button type="button" class="secondary" [disabled]="busy()||!turns().length" (click)="memory('save')">Speichern</button>
       <button type="button" class="secondary" [disabled]="busy()" (click)="memory('load')">Laden</button>
       <button type="button" class="secondary" [disabled]="busy()" (click)="memory('delete')">Speicher löschen</button></div>
     </details>
     @if(turns().length){<button class="secondary" type="button" [disabled]="busy()" (click)="clear()">Chat löschen</button>}
   </section>
 }`
})
export class GuideChat {
 readonly review=output<{event:MouseEvent;id:string}>();
 readonly risks=signal<Risk[]>([]);
 readonly riskError=signal(false);
 readonly notice=signal('');
 private timer?:number;
 ngOnInit(){
   void this.refresh();
   this.timer=window.setInterval(()=>{if(!document.hidden)void this.refresh();},60000);
 }
 ngOnDestroy(){window.clearInterval(this.timer);}
 async refresh(){
   try{this.risks.set(await this.api().risks());this.riskError.set(false);}
   catch{this.risks.set([]);this.riskError.set(true);}
 }
 labels(tools:string[]|undefined){
   const names:Record<string,string>={INVENTORY:'Lager',SUPPLIER:'Angebote',PROCUREMENT:'Einkauf',FORECAST:'Prognose',INGREDIENTS:'Zutaten'};
   return tools?.map(t=>names[t]).join(' · ');
 }
 async calculate(c:Candidate){
   if(this.busy())return;
   this.busy.set(true);this.error.set('');
   try{
     const result=await this.api().calculate(c.id);
     this.turns.update(ts=>ts.map(t=>({...t,candidates:t.candidates?.map(item=>item.id===c.id?{...item,calculate:false}:item)})));
     this.notice.set(result.sku+' · '+result.quantity+' Stück. Aktuellen Status im Vorgang prüfen.');
   }catch{this.error.set('Berechnung fehlgeschlagen. Import prüfen.');}
   finally{this.busy.set(false);}
 }
 history(){return this.turns().slice(-3).map(({question,answer})=>({question,answer:answer.slice(0,900)}));}
 async memory(action:'save'|'delete'|'load'){
   this.busy.set(true);this.notice.set('');this.error.set('');
   try{
     if(action==='load'){
       const saved=await this.api().memory();
       if(!saved.length){this.notice.set('Kein gespeichertes Gespräch.');return;}
       this.clear();
       this.turns.set(saved.map(t=>({...t,mode:'Gespeichert',area:'Frühere Daten'})));
     }else{
       await this.api().saveMemory(action==='save'?this.history():[]);
       this.notice.set(action==='save'?'Gespräch gespeichert.':'Gespeichertes Gespräch gelöscht.');
     }
   }catch{this.error.set('Gesprächsspeicher nicht verfügbar.');}
   finally{this.busy.set(false);}
 }
 readonly supplierLink=input('');
 readonly directory=output<MouseEvent>();
 readonly prompts=input<string[]>([]);
 readonly api=input.required<Api>();
 readonly page=input.required<string>();
 readonly cloudAvailable=input(false);
 readonly names:Record<string,string>={dashboard:'Dashboard',import:'Absatzimport',vorgaenge:'Vorgänge',lager:'Lager',wissen:'Einkaufswissen',partner:'Lieferanten',vorgang:'Bestellung'};
 readonly turns=signal<(ChatTurn & {mode:string;area:string;analysis?:string;tools?:string[];candidates?:Candidate[]})[]>([]);
 readonly busy=signal(false);
 readonly open=signal(false);
 readonly error=signal('');
 question='';
 pending='';
 cloud=false;
 clear(){this.notice.set('');this.turns.set([]);this.error.set('');this.question='';this.cloud=false;}
 async send(log:HTMLElement,q=this.question.trim()){
   if(!q||this.busy())return;
   const page=this.page();
   this.busy.set(true);this.error.set('');this.pending=q;
   const scroll=()=>requestAnimationFrame(()=>log.scrollTop=log.scrollHeight);
   scroll();
   try{
     this.notice.set('');const history=this.history();
     const result=await this.api().guide(page,q,history,this.cloud);
     this.turns.update(ts=>[...ts.slice(-29),{question:q,answer:result.message,analysis:result.analysis,candidates:result.candidates,tools:result.tools,mode:result.mode,area:this.names[page]}]);
     this.question='';
   }catch{this.error.set('Antwort nicht verfügbar. Bitte erneut versuchen.');}
   finally{this.busy.set(false);scroll();}
 }
}
