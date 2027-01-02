import {Component, input, output, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Api, ChatTurn} from './api';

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
   <button class="toggle" type="button" (click)="open.set(true)">✦ KI-Chat</button>
 } @else {
   <section aria-label="KI-Chat" (keydown.escape)="open.set(false)">
     <div class="row"><strong>KI-Chat · {{names[page()]}}</strong>
       <button class="secondary" type="button" (click)="open.set(false)">Schließen</button></div>
     <div class="log" role="log" #log>
       @if (!turns().length) {
         <p>Wie kann ich dir helfen? Ich kann Bestände prüfen und je nach Rolle Bestellvorschläge, Zutaten und Angebote vergleichen.</p>
         <button class="secondary" type="button" [disabled]="busy()" (click)="send(log,'Was kann ich hier mit meiner Rolle machen?')">Was kann ich hier tun?</button>
         @for(prompt of prompts();track prompt){
           <button class="secondary" type="button" [disabled]="busy()" (click)="send(log,prompt)">{{prompt}}</button>
         }
       }
       @for(t of turns(); track $index){
         <p class="mine">{{t.question}}</p><small>{{t.mode}} · {{t.area}}</small><p>{{t.answer}}</p>@if(t.analysis){<strong>KI-Einschätzung</strong><p>{{t.analysis}}</p>}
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
     @if(turns().length){<button class="secondary" type="button" [disabled]="busy()" (click)="clear()">Chat löschen</button>}
   </section>
 }`
})
export class GuideChat {
 readonly supplierLink=input('');
 readonly directory=output<MouseEvent>();
 readonly prompts=input<string[]>([]);
 readonly api=input.required<Api>();
 readonly page=input.required<string>();
 readonly cloudAvailable=input(false);
 readonly names:Record<string,string>={import:'Absatzimport',vorgaenge:'Vorgänge',lager:'Lager',wissen:'Einkaufswissen',partner:'Lieferanten',vorgang:'Bestellung'};
 readonly turns=signal<(ChatTurn & {mode:string;area:string;analysis?:string})[]>([]);
 readonly busy=signal(false);
 readonly open=signal(false);
 readonly error=signal('');
 question='';
 pending='';
 cloud=false;
 clear(){this.turns.set([]);this.error.set('');this.question='';this.cloud=false;}
 async send(log:HTMLElement,q=this.question.trim()){
   if(!q||this.busy())return;
   const page=this.page();
   this.busy.set(true);this.error.set('');this.pending=q;
   const scroll=()=>requestAnimationFrame(()=>log.scrollTop=log.scrollHeight);
   scroll();
   try{
     const history=this.turns().slice(-3).map(({question,answer})=>({question,answer:answer.slice(0,900)}));
     const result=await this.api().guide(page,q,history,this.cloud);
     this.turns.update(ts=>[...ts.slice(-29),{question:q,answer:result.message,analysis:result.analysis,mode:result.mode,area:this.names[page]}]);
     this.question='';
   }catch{this.error.set('Antwort nicht verfügbar. Bitte erneut versuchen.');}
   finally{this.busy.set(false);scroll();}
 }
}
