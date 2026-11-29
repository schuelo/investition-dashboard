import {assert,quoteState} from './domain.mjs';
export function advancePaper(account,assets,reports,barsById,now=new Date()){
 const today=now.toISOString().slice(0,10),next=structuredClone(account||{currency:'EUR',cash:10000,initial:10000,holdings:[],trades:[],curve:[],started_on:today,processed:[]});
 next.started_on||=today;next.processed||=[];next.late_signals||=0;const candidates=[];
 for(const report of reports){
  const asset=assets.find(a=>a.id===report.security_id),r=report.result;if(!asset||asset.currency!==next.currency||asset.archived_at||!r?.actionable)continue;
  const bars=(barsById[asset.id]||[]).toSorted((a,b)=>a.date.localeCompare(b.date)),execution=bars.find(b=>b.date>report.created_at.slice(0,10));
  if(!execution||execution.date<next.started_on||execution.date>today)continue;
  const key=report.id+'|'+execution.date;if(next.processed.includes(key)||next.trades.some(t=>t.key===key))continue;candidates.push({asset,report,execution,key});
 }
 candidates.sort((a,b)=>a.execution.date.localeCompare(b.execution.date)||a.report.created_at.localeCompare(b.report.created_at)||a.key.localeCompare(b.key));
 for(const {asset,report,execution,key} of candidates){
  next.processed.push(key);if(next.last_processed_date&&execution.date<next.last_processed_date){next.late_signals++;continue;}next.last_processed_date=execution.date;
  const held=next.holdings.find(h=>h.security_id===asset.id),fee=.0025,r=report.result,t=r.technicals,positiveTrend=t?.last>t?.sma50&&t?.sma20>t?.sma50;
  if(held&&['reduce','sell'].includes(r.decision.code)){
   const quantity=r.decision.code==='sell'?held.quantity:held.quantity/2;next.cash+=quantity*execution.open*(1-fee);held.quantity-=quantity;
   next.trades.push({key,security_id:asset.id,symbol:asset.symbol,date:execution.date,side:'sell',quantity,price:execution.open,cost:quantity*execution.open*fee,report_id:report.id});
  }else if(!held&&(r.decision.code==='buy_staged'||r.decision.code==='hold'&&positiveTrend)&&next.cash>0){
   const spend=Math.min(next.initial*.1,next.cash),quantity=spend/(execution.open*(1+fee));next.cash-=spend;next.holdings.push({security_id:asset.id,quantity});
   next.trades.push({key,security_id:asset.id,symbol:asset.symbol,date:execution.date,side:'buy',quantity,price:execution.open,cost:quantity*execution.open*fee,report_id:report.id});
  }
 }
 next.holdings=next.holdings.filter(h=>h.quantity>1e-10);assert(next.cash>=-1e-6,'Negativer Simulationsbestand.');
 let value=next.cash,missing=0,stale=0;const dates=[];
 for(const h of next.holdings){const b=barsById[h.security_id]?.at(-1);if(!b)missing++;else{value+=h.quantity*b.close;dates.push(b.date);if(quoteState({price:b.close,date:b.date},null,now).code!=='current')stale++;}}
 if(!missing)next.curve=next.curve.filter(p=>p.date!==today).concat({date:today,value}).slice(-1000);
 const reference=assets.find(a=>a.id===next.benchmark_security_id)||assets.find(a=>a.currency===next.currency&&!a.archived_at&&(barsById[a.id]||[]).length);if(reference)next.benchmark_security_id=reference.id;
 const referenceBars=(barsById[reference?.id]||[]).filter(b=>b.date>=next.started_on),first=referenceBars[0],benchmark=first?{symbol:reference.symbol,currency:next.currency,started_on:first.date,curve:next.curve.flatMap(p=>{const bar=referenceBars.filter(b=>b.date<=p.date).at(-1);return bar?[{date:p.date,value:next.initial*bar.close/first.open}]:[]}),method:'Buy-and-hold desselben Referenzwerts ab erster vorhandener Eröffnung im Modellzeitraum; ohne Wiederanlage oder Kosten.'}:null;
 return {...next,as_of:now.toISOString(),value:missing?null:value,missing,stale,data_date:dates.sort()[0]||null,benchmark,method:'Nur fiktiv: maximal 10 % Startkapital je Wert, nächste vorhandene Tageseröffnung nach Bericht, 0,25 % Kosten pro Seite. Signale und Cash werden chronologisch verarbeitet. Verspätete historische Signale werden nicht rückwirkend gehandelt.'};
}
