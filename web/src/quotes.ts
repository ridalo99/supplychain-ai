import {Directory} from './api';

export function parseQuote(text:string,unit:string){
  const accepted=unit==='Stk.'?'Stück|Stk\\.?':unit==='l'?'Liter|l':'kg|Kilogramm';
  const price=new RegExp('(\\d+(?:[,.]\\d{1,2})?)\\s*(?:€|EUR)\\s*(?:netto\\s*)?(?:/|je|pro)\\s*(?:'+accepted+')(?![a-z])','i');
  const minimum=new RegExp('(?:ab|Mindestmenge|Mindestbestellmenge)[: ]+([0-9]+)\\s*(?:'+accepted+')(?![a-z])','i');
  const days=/(?:Lieferzeit|Lieferung in|lieferbar in)[: ]+(\d+)\s*Tage?/i;
  const amount=text.match(price);
  const delivery=text.match(days);
  const min=text.match(minimum);
  return {price:amount?Number(amount[1].replace(',','.')):null,days:delivery?Number(delivery[1]):null,minimum:min?Number(min[1]):null};
}

export function ranking(directory:Directory|null,sku:string,amount:number,deadline:number){
  if(!directory||!Number.isInteger(amount)||amount<1||amount>1000000||!Number.isInteger(deadline)||deadline<1)return [];
  const rows=directory.entries.flatMap(e=>e.offers.filter(o=>o.sku===sku).map(o=>{
    const qty=Math.max(amount,o.minimum);
    return {supplier:e.supplier,qty,days:o.days,total:Math.round(o.price*100)*qty/100,late:o.days>deadline};
  }));
  const cheapest=Math.min(...rows.map(r=>r.total));
  const fastest=Math.min(...rows.map(r=>r.days));
  const reliable=rows.every(r=>r.supplier.reliability!=null);
  return rows.map(r=>({...r,reliable,score:Math.round((50*cheapest/r.total+30*fastest/r.days+
    (reliable?0.2*r.supplier.reliability!:0))*(reliable?1:1.25))}))
    .sort((a,b)=>Number(a.late)-Number(b.late)||b.score-a.score||a.total-b.total);
}
