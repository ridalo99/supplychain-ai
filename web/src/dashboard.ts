import {Component,computed,input,output,signal} from '@angular/core';
import {Api,Month,Report} from './api';

@Component({
 selector:'sc-dashboard',
 templateUrl:'./dashboard.html',
 styleUrl:'./dashboard.css'
})
export class Dashboard {
 readonly api=input.required<Api>();
 readonly inventory=output<{event:MouseEvent;sku:string}>();
 readonly report=signal<Report|null>(null);
 readonly busy=signal(false);
 readonly error=signal(false);
 readonly analysis=signal('');
 readonly thinking=signal(false);
 readonly span=signal(6);
 readonly chosen=signal('');
 readonly metric=signal<'approvals'|'units'|'cost'>('approvals');
 readonly months=computed(()=>this.report()?.months.slice(-this.span())??[]);
 readonly selected=computed(()=>this.months().find(m=>m.period===this.chosen())??this.months().at(-1));
 readonly total=computed(()=>this.months().reduce((s,m)=>({orders:s.orders+m.approvals,units:s.units+m.units,cost:s.cost+(m.cost??0),priced:s.priced+(m.priced??0),food:s.food+(m.pizza??0)+(m.cafe??0)}),{orders:0,units:0,cost:0,priced:0,food:0}));
 readonly peak=computed(()=>Math.max(1,...this.months().map(m=>m[this.metric()]??0)));
 readonly values=computed(()=>this.report()?.stock.filter(i=>i.valuation!=null)??[]);
 readonly capital=computed(()=>this.values().reduce((n,i)=>n+i.valuation!,0));
 readonly warnings=computed(()=>this.report()?.stock.filter(i=>i.late>0||i.available<=i.safety)??[]);
 updated='';
 private timer?:number;
 ngOnInit(){void this.load();this.timer=window.setInterval(()=>{if(!document.hidden&&!this.thinking())void this.load();},60000);}
 ngOnDestroy(){window.clearInterval(this.timer);}
 async load(){
   if(this.busy())return;
   this.busy.set(true);
   try{
     const data=await this.api().dashboard();
     if(JSON.stringify(data)!==JSON.stringify(this.report()))this.analysis.set('');
     this.report.set(data);this.error.set(false);
     this.updated=new Date().toLocaleString('de-DE');
   }catch{this.error.set(true);}
   finally{this.busy.set(false);}
 }
 async summarize(){
   this.thinking.set(true);
   try{this.analysis.set((await this.api().reportSummary()).text||'Keine verlässliche KI-Antwort verfügbar.');}
   catch{this.analysis.set('Lokales Modell nicht erreichbar.');}
   finally{this.thinking.set(false);}
 }
 money(value:number|null){return value==null?'–':value.toLocaleString('de-DE',{style:'currency',currency:'EUR'});}
 value(m:Month){return this.metric()==='cost'?this.money(m.cost):String(m[this.metric()]);}
 period(m:Month){return m.period.slice(5)+'.'+m.period.slice(2,4);}
 print(){window.print();}
 excel(){
   const data=this.report();if(!data)return;
   const sheets: [string, (string|number|null)[][]][]=[
     ['Freigaben UTC',[['Monat','Industrie','Stück',...(data.savings?['Mit Preis','Schätzung netto EUR']:[]),...(this.selected()?.cafe!=null?['Café','Pizzeria']:[])],
       ...this.months().map(m=>[m.period,m.approvals,m.units,...(data.savings?[m.priced,m.cost]:[]),...(m.cafe!=null?[m.cafe,m.pizza]:[])])]],
     ['Lager',[['SKU','Artikel','Bestand','Frei','Sicherheit','Überfällig',...(data.savings?['Schätzwert EUR']:[])],...data.stock.map(i=>[i.sku,i.name,i.physical,i.available,i.safety,i.late,...(data.savings?[i.valuation]:[])])]],
     ['Lieferanten',[['Lieferant','Aufträge','Bestellt','Erhalten','Überfällige Aufträge'],...data.vendors.map(v=>[v.supplier,v.orders,v.ordered,v.received,v.overdue])]],
     ['Prognose',[['SKU','Stand','MAE Modell','MAE Basis'],...data.forecasts.map(f=>[f.sku,f.cutoff,f.candidate,f.baseline])]]
   ];
   if(data.savings)sheets.push(['Potenzial',[['SKU','Referenz','Alternative','Potenzial EUR'],...data.savings.map(s=>[s.sku,s.ref,s.supplier,s.potential])]]);
   const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
   const xml='<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+sheets.map(([name,rows])=>
     '<Worksheet ss:Name="'+name+'"><Table>'+rows.map(row=>'<Row>'+row.map(v=>v==null?'<Cell/>':'<Cell><Data ss:Type="'+(typeof v==='number'?'Number':'String')+'">'+escape(String(v))+'</Data></Cell>').join('')+'</Row>').join('')+'</Table></Worksheet>').join('')+'</Workbook>';
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([xml],{type:'application/vnd.ms-excel'}));
   a.download='SupplyChain-'+this.selected()?.period+'.xml';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
}
