export const VERSION='1.0.0';
export class AppError extends Error{constructor(message,status=422){super(message);this.status=status;}}
export const assert=(ok,message,status=422)=>{if(!ok)throw new AppError(message,status);};
export const uuid=value=>/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value||'');
export function number(value,{min=0,max=1e12,required=true}={}){
 if(value===''||value==null){assert(!required,'Eine Zahl eingeben.');return null;}
 const raw=typeof value==='string'?value.trim().replace(',','.'):value;
 assert(typeof raw==='number'||/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw),'Zahl ohne Tausendertrennzeichen eingeben, z. B. 12,5.');
 const n=Number(raw);assert(Number.isFinite(n)&&n>=min&&n<=max,'Zahl außerhalb des zulässigen Bereichs.');return n;
}
export function validIsin(value){
 if(!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(value||''))return false;
 const d=[...value].map(c=>/[A-Z]/.test(c)?c.charCodeAt(0)-55:c).join('');let s=0;
 for(let i=d.length-1,k=0;i>=0;i--,k++){let n=Number(d[i])*(k%2?2:1);s+=n>9?n-9:n;}return s%10===0;
}
export function day(value,now=new Date()){
 const stamp=Date.parse(value+'T12:00:00Z');assert(/^\d{4}-\d{2}-\d{2}$/.test(value||'')&&Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===value,'Gültiges Datum erforderlich.');
 assert(value<=now.toISOString().slice(0,10),'Datum liegt in der Zukunft.');return value;
}
export const text=(v,n=160)=>String(v||'').trim().slice(0,n);
export function securityInput(raw){
 const symbol=text(raw.symbol,40).toUpperCase(),currency=text(raw.currency,3).toUpperCase(),isin=text(raw.isin,12).toUpperCase(),wkn=text(raw.wkn,6).toUpperCase();
 assert(/^[A-Z0-9_^+\-]{1,25}\.[A-Z0-9]{1,12}$/.test(symbol),'Notierung mit Handelsplatz eingeben, z. B. SDF.XETRA.');
 assert(/^[A-Z]{3}$/.test(currency),'Dreistellige Notierungswährung erforderlich.');
 assert(!symbol.endsWith('.XETRA')||currency==='EUR','Für die Xetra-Notierung EUR bestätigen.');assert(!symbol.endsWith('.US')||currency==='USD','Für die US-Notierung USD bestätigen.');
 assert(!isin||validIsin(isin),'ISIN ist ungültig.');assert(!wkn||/^[A-Z0-9]{6}$/.test(wkn),'WKN sechsstellig mit führenden Nullen eingeben.');
 assert(text(raw.name),'Name des Wertpapiers fehlt.');assert(raw.confirmed===true,'Wertpapier, Handelsplatz und Währung bestätigen.');
 return {symbol,currency,isin,wkn,name:text(raw.name),kind:raw.kind==='ETF'?'ETF':'Aktie',confirmed:true};
}
export function positionInput(raw,now=new Date()){
 assert(uuid(raw.security_id),'Wertpapier zuerst speichern.');
 assert(!raw.id||uuid(raw.id),'Bestandskennung ungültig.');
 if(raw.close===true){assert(uuid(raw.id)&&raw.confirmed===true,'Ausbuchen ausdrücklich bestätigen.');return {id:raw.id,security_id:raw.security_id,close:true};}
 const quantity=number(raw.quantity,{min:1e-10,max:1e10}),entry=number(raw.entry,{min:.00000001,max:1e10});
 assert(quantity*entry<=1e13,'Positionswert zu groß.');
 return {id:raw.id||null,security_id:raw.security_id,quantity,entry,opened_on:raw.opened_on?day(raw.opened_on,now):null,close:false};
}
export function quoteState(quote,attempt,now=new Date()){
 if(!quote||!Number.isFinite(Number(quote.price))||Number(quote.price)<=0||!quote.date)return {code:'missing',label:'Kurs fehlt'};
 const date=Date.parse(quote.date+'T12:00Z');if(!Number.isFinite(date)||quote.date>now.toISOString().slice(0,10))return {code:'missing',label:'Kursdatum ungültig'};
 let business=0,d=new Date(quote.date+'T12:00Z');for(let i=0;i<370&&d.toISOString().slice(0,10)<now.toISOString().slice(0,10);i++){d.setUTCDate(d.getUTCDate()+1);if(![0,6].includes(d.getUTCDay()))business++;}
 if(business>1)return {code:'stale',label:'Kurs veraltet'};
 if(attempt?.status==='failed')return {code:'failed',label:'Abruf fehlgeschlagen'};
 return {code:'current',label:quote.source==='manual'?'Manuell bewertet':'Gespeicherter Kurs'};
}
export function chosenQuote(asset){return asset?.manual_quote?.price?{...asset.manual_quote,source:'manual'}:asset?.quote?.price?asset.quote:null;}
export function recommendation(asset,report,now=new Date()){
 if(!report)return {code:'review',label:'Analyse offen',current:false};
 const r=report.result||report,q=chosenQuote(asset),changed=q&&(q.date>r.price_date||q.date===r.price_date&&Math.abs(Number(q.price)-Number(r.price))>Math.max(1e-8,Math.abs(Number(r.price))*1e-8)),news=Date.parse(asset.news?.latest_at||'')>Date.parse(report.created_at||r.created_at||'');
 const holdingChanged=Date.parse(asset.position_changed_at||'')>Date.parse(report.created_at||r.created_at||''),valid=r.actionable===true&&!asset.archived_at&&!holdingChanged&&!changed&&!news&&quoteState({price:r.price,date:r.price_date},null,now).code==='current';
 return valid?{code:r.decision.code,label:r.decision.label,current:true}:{code:'review',label:news?'News prüfen':holdingChanged?'Bestand geändert · prüfen':changed?'Analyse aktualisieren':'Daten prüfen',current:false};
}
export function portfolio(data,now=new Date()){
 const groups=new Map(),holdings=[];
 for(const asset of data.securities||[]){
  const lots=(data.positions||[]).filter(p=>p.security_id===asset.id&&!p.closed_at&&(Number(p.quantity)>0||p.needs_review));if(!lots.length)continue;
  const complete=lots.every(p=>!p.needs_review&&Number(p.quantity)>0&&Number(p.entry)>0),quantity=lots.every(p=>Number(p.quantity)>0)?lots.reduce((s,p)=>s+Number(p.quantity),0):null,cost=complete?lots.reduce((s,p)=>s+Number(p.quantity)*Number(p.entry),0):null,q=chosenQuote(asset),status=quoteState(q,asset.attempt,now),value=!complete||status.code==='missing'?null:quantity*Number(q.price);
  const report=(data.reports||[]).filter(r=>r.security_id===asset.id).sort((a,b)=>b.created_at.localeCompare(a.created_at))[0];
  const h={asset,lots,quantity,cost,entry:cost!==null&&quantity?cost/quantity:null,quote:q,status,value,gain:value===null||cost===null?null:value-cost,report,recommendation:recommendation(asset,report,now),needs_review:!complete};holdings.push(h);
  if(!groups.has(asset.currency))groups.set(asset.currency,{currency:asset.currency,cost:0,value:0,missing:0,stale:0,count:0,entry_missing:false});const g=groups.get(asset.currency);if(cost===null)g.entry_missing=true;else g.cost+=cost;g.count++;if(value===null)g.missing++;else g.value+=value;if(status.code!=='current')g.stale++;
 }
 return {holdings,groups:[...groups.values()].map(g=>({...g,cost:g.entry_missing?null:g.cost,value:g.missing===g.count?null:g.value,gain:g.missing||g.entry_missing?null:g.value-g.cost,partial:g.missing>0}))};
}
export const CATALOG=[
 {name:'K+S',symbol:'SDF.XETRA',currency:'EUR',isin:'DE000KSAG888',wkn:'KSAG88',kind:'Aktie'},
 {name:'Volkswagen Vorzüge',symbol:'VOW3.XETRA',currency:'EUR',isin:'DE0007664039',wkn:'766403',kind:'Aktie'},
 {name:'Schneider Electric',symbol:'SU.PA',currency:'EUR',isin:'FR0000121972',wkn:'860180',kind:'Aktie'},
 {name:'NVIDIA',symbol:'NVDA.US',currency:'USD',isin:'US67066G1040',wkn:'918422',kind:'Aktie'},
 {name:'BASF',symbol:'BAS.XETRA',currency:'EUR',isin:'DE000BASF111',wkn:'BASF11',kind:'Aktie'}
 ,{name:'Akzo Nobel',symbol:'AKZA.AS',currency:'EUR',isin:'NL0013267909',wkn:'A2PB32',kind:'Aktie'}
];
export function suggestWidget(asset){
 const reviewed={'DE000KSAG888':'GETTEX:SDF','DE0007664039':'GETTEX:VOW3'};
 if(asset.currency==='EUR'&&reviewed[asset.isin])return reviewed[asset.isin];
 if(asset.isin==='US67066G1040'&&asset.currency==='USD')return 'NASDAQ:NVDA';
 const [ticker,venue]=asset.symbol.split('.'),exchange={XETRA:'XETR',PA:'EURONEXT',AS:'EURONEXT',SW:'SIX',LSE:'LSE',HK:'HKEX',TO:'TSX'}[venue];return exchange?exchange+':'+ticker:'';
}
export function searchLocal(query,own=[]){const q=text(query).toLowerCase();return [...own,...CATALOG].filter(a=>[a.name,a.symbol,a.isin,a.wkn].some(v=>v?.toLowerCase().includes(q))).filter((a,i,arr)=>arr.findIndex(b=>a.symbol===b.symbol&&a.currency===b.currency)===i).slice(0,20);}
export const PERIODS=['1W','1M','3M','1J','Max'];
export function chartWindow(points,period='Max',now=new Date()){
 const valid=points.filter(p=>/^\d{4}-\d{2}-\d{2}$/.test(p.date)&&p.date<=now.toISOString().slice(0,10)&&Number.isFinite(p.value)).sort((a,b)=>a.date.localeCompare(b.date));
 const dedup=[...new Map(valid.map(p=>[p.date,p])).values()],last=dedup.at(-1);if(!last)return [];
 const days={'1W':7,'1M':31,'3M':93,'1J':366}[period];if(!days)return dedup;
 const start=new Date(last.date+'T12:00Z');start.setUTCDate(start.getUTCDate()-days);return dedup.filter(p=>p.date>=start.toISOString().slice(0,10));
}
export function widgetInput(asset,raw){
 const symbol=text(raw.symbol,50).toUpperCase();assert(raw.confirmed===true&&/^[A-Z0-9_]{2,20}:[A-Z0-9._^+\-]{1,30}$/.test(symbol),'TradingView-Kennung und Identität bestätigen.');
 const isin=text(raw.isin,12).toUpperCase();assert(validIsin(isin)&&(!asset.isin||asset.isin===isin),'Gleiche gültige ISIN erforderlich.');
 assert(!symbol.startsWith('GETTEX:')||asset.currency==='EUR','gettex separat nur als EUR-Anzeige zuordnen.');return {symbol,isin,currency:asset.currency,confirmed:true};
}
