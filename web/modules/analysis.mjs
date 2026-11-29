import {assert,number,day,quoteState} from './domain.mjs';
const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
const round=v=>Number.isFinite(v)?Number(v.toPrecision(8)):null;
export function normalizeBars(raw,now=new Date()){
 assert(Array.isArray(raw)&&raw.length<=2500,'Maximal 2.500 Tageskerzen importieren.');const map=new Map();
 for(const row of raw){const date=day(String(row.date||'').slice(0,10),now),open=number(row.open,{min:1e-8}),high=number(row.high,{min:1e-8}),low=number(row.low,{min:1e-8}),close=number(row.close,{min:1e-8}),volume=number(row.volume??0);
 assert(date<now.toISOString().slice(0,10),'Nur abgeschlossene Tageskerzen verwenden.');assert(high>=Math.max(open,close)&&low<=Math.min(open,close)&&high>=low,'OHLC-Werte widersprechen sich.');
 const bar={date,open,high,low,close,volume};assert(!map.has(date)||JSON.stringify(map.get(date))===JSON.stringify(bar),'Widersprüchliche Kerzen am selben Datum.');map.set(date,bar);}
 return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export function parseCsv(csv,now=new Date()){
 assert(typeof csv==='string'&&csv.length<600000,'CSV ist zu groß.');const rows=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/),sep=rows[0]?.includes(';')?';':',';
 const headers=rows.shift().toLowerCase().split(sep).map(s=>s.trim().replace(/^"|"$/g,''));const fields=['date','open','high','low','close','volume'];
 assert(fields.slice(0,5).every(f=>headers.includes(f)),'CSV-Spalten: date,open,high,low,close,volume.');
 return normalizeBars(rows.filter(s=>s.trim()).map(line=>Object.fromEntries(line.split(sep).map((value,i)=>[headers[i],value.trim().replace(/^"|"$/g,'')]))),now);
}
export function technicals(bars){
 const c=bars.map(b=>b.close),last=c.at(-1),sma=n=>c.length>=n?avg(c.slice(-n)):null;
 let gain=0,loss=0;for(let i=1;i<=14;i++){gain+=Math.max(0,c[i]-c[i-1]);loss+=Math.max(0,c[i-1]-c[i]);}gain/=14;loss/=14;
 for(let i=15;i<c.length;i++){gain=(gain*13+Math.max(0,c[i]-c[i-1]))/14;loss=(loss*13+Math.max(0,c[i-1]-c[i]))/14;}
 const rsi=!gain&&!loss?50:!loss?100:100-100/(1+gain/loss),trs=bars.slice(1).map((b,i)=>Math.max(b.high-b.low,Math.abs(b.high-c[i]),Math.abs(b.low-c[i])));let atr=avg(trs.slice(0,14));for(const tr of trs.slice(14))atr=(atr*13+tr)/14;
 const ema=(arr,n)=>{let v=avg(arr.slice(0,n));return arr.slice(n).reduce((s,x)=>s.concat(v=x*2/(n+1)+v*(1-2/(n+1))),[v]);};
 const fast=ema(c,12),slow=ema(c,26),macd=slow.map((v,i)=>fast[i+14]-v),signal=ema(macd,9).at(-1),spread=Math.sqrt(avg(c.slice(-20).map(x=>(x-sma(20))**2)));
 const support=Math.min(...bars.slice(-20).map(b=>b.low)),resistance=Math.max(...bars.slice(-20).map(b=>b.high)),volume=avg(bars.slice(-20).map(b=>b.volume));
 return Object.fromEntries(Object.entries({last,sma20:sma(20),sma50:sma(50),sma200:sma(200),rsi,atr,macd:macd.at(-1),macdSignal:signal,support,resistance,bollingerLow:sma(20)-2*spread,bollingerHigh:sma(20)+2*spread,volumeRatio:volume?bars.at(-1).volume/volume:null}).map(([k,v])=>[k,round(v)]));
}
export function simulate(bars,days=20,{paths=400,seed=8128}={}){
 const returns=bars.slice(1).map((b,i)=>Math.log(b.close/bars[i].close));let state=seed>>>0;const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
 const trajectories=[];for(let p=0;p<paths;p++){let price=bars.at(-1).close;const path=[price];for(let d=0;d<days;d++){price*=Math.exp(returns[Math.floor(random()*returns.length)]);path.push(price);}trajectories.push(path);}
 const quantile=(a,q)=>{const s=a.toSorted((a,b)=>a-b),i=(s.length-1)*q,l=Math.floor(i);return s[l]+(s[Math.ceil(i)]-s[l])*(i-l);};
 const bands=Array.from({length:days+1},(_,d)=>{const a=trajectories.map(p=>p[d]);return {day:d,low:round(quantile(a,.1)),median:round(quantile(a,.5)),high:round(quantile(a,.9))};});
 return {days,paths,bands,up_fraction:trajectories.filter(p=>p.at(-1)>p[0]).length/paths,method:'Bootstrap historischer Tagesrenditen; keine kalibrierte Trefferwahrscheinlichkeit',stress:round(bars.at(-1).close*Math.exp(Math.min(...returns)*Math.sqrt(days)))};
}
export function analyze({asset,bars:raw,news=[],sources=[],previous=[],options={},now=new Date()}){
 const lookback=Number(options.lookback||252),days=Number(options.days||20);assert([60,126,252,756,1260,2000].includes(lookback),'Historienfenster ungültig.');assert([5,20,60,120,252].includes(days),'Horizont ungültig.');
 const bars=normalizeBars(raw,now).slice(-lookback),last=bars.at(-1),quality=quoteState(last?{price:last.close,date:last.date}:null,null,now),fresh=quality.code==='current';
 const base={version:'1.0.0',created_at:now.toISOString(),symbol:asset.symbol,currency:asset.currency,price:last?.close||null,price_date:last?.date||null,count:bars.length,days,lookback,mode:options.deep?'deep':'standard',sources,news:news.slice(0,20),previous:previous.slice(0,5).map(r=>({id:r.id,date:r.created_at,decision:r.result?.decision,price:r.result?.price,price_date:r.result?.price_date})),actionable:false,decision:{code:'review',label:'Prüfen'},levels:null,limitations:['Modellannahmen, keine Zusage künftiger Kurse.','Nachrichten sind zeitlich begrenzte Fundstellen; Markteinpreisung nicht vollständig messbar.']};
 if(bars.length<60)return {...base,reason:'Mindestens 60 abgeschlossene OHLCV-Tageskerzen nötig. Bestand und Notizen bleiben nutzbar.',techniques:[],simulation:null};
 const t=technicals(bars),bull=t.last>t.sma50&&t.sma20>t.sma50,weak=t.last<t.sma50&&t.macd<t.macdSignal,held=Number(asset.quantity)>0;
 const riskNews=news.some(n=>n.risk==='high'),code=!fresh?'review':riskNews?'review':weak?(held?'reduce':'wait'):bull&&t.rsi<70?(held?'hold':'buy_staged'):held?'hold':'wait';
 const labels={review:'Prüfen',reduce:'Teilverkauf prüfen',wait:'Abwarten',hold:'Halten',buy_staged:'In Teilen kaufen prüfen'};
 const entry=Math.max(t.support,Math.min(t.last,t.sma20)),stop=Math.min(entry-t.atr*2,t.support-t.atr*.5),target=Math.max(t.resistance,entry+(entry-stop)*2);
 const simulation=simulate(bars,days,{paths:options.deep?1000:400}),levels=fresh&&!riskNews&&stop>0?{entry:round(entry),stop:round(stop),target:round(target),risk_reward:round((target-entry)/(entry-stop)),staged:[.5,.3,.2],conditional:true}:null;
 return {...base,actionable:fresh&&!riskNews,decision:{code,label:labels[code]},reason:!fresh?'Die Historie ist veraltet. Schwellen bleiben gesperrt.':riskNews?'Neue Risikomeldung erfordert inhaltliche Prüfung; keine neuen Kauf-/Stop-Schwellen.':weak?'Kurs unter SMA50 und negatives MACD-Signal; Risiko reduzieren oder Stabilisierung abwarten.':bull?'SMA20/SMA50 zeigen einen positiven Trend. Einstieg nur bedingt und gestaffelt.':'Gemischtes Trendbild; kein belastbarer neuer Einstieg.',levels,technicals:t,simulation,
 techniques:[{name:'SMA 20 / 50 / 200',value:[t.sma20,t.sma50,t.sma200],explanation:'Trendfilter; SMA200 erst ab 200 vorhandenen Tageskerzen.'},{name:'RSI 14 (Wilder)',value:t.rsi,explanation:'Momentum: unter 30 schwach, über 70 heiß; allein kein Kaufsignal.'},{name:'MACD 12/26/9',value:[t.macd,t.macdSignal],explanation:'Vergleich der MACD-Linie mit ihrer Signallinie.'},{name:'ATR 14 (Wilder)',value:t.atr,explanation:'Schwankungsmaß für bedingten Abstand des Stops; schützt nicht vor Kurslücken.'},{name:'Unterstützung / Widerstand 20',value:[t.support,t.resistance],explanation:'Extremwerte der letzten 20 vorhandenen Handelstage; kein garantierter Boden.'},{name:'Bollinger 20 / 2σ',value:[t.bollingerLow,t.bollingerHigh],explanation:'Historisches Schwankungsband um den SMA20.'}],
 limitations:[...base.limitations,...(bars.length<lookback?['Gewählter Rückblick ist länger als die vorhandene Historie.']:[]),...(news.length?['Automatische Newswertung ist ein regelbasierter Hinweis, kein Expertenurteil.']:['Keine passenden aktuellen News gefunden; keine positive Entwarnung.']), 'Bootstrap berücksichtigt keine veränderten Marktregime, illiquide Preise, Delistings oder zukünftige Sondereffekte.']};
}
export function leverageModel(report,raw){
 assert(report.simulation,'Zuerst eine Simulation mit ausreichender Historie erstellen.');const factor=number(raw.factor||3,{min:1,max:30}),barrier=number(raw.barrier||0),ratio=number(raw.ratio||1,{min:1e-8}),short=raw.direction==='short',price=report.price;
 assert(raw.confirmed===true,'Produktdaten, Währung und Modellgrenzen bestätigen.');assert(raw.type!=='ko'||(barrier>0&&(short?barrier>price:barrier<price)),'KO-Barriere liegt auf der falschen Seite des Basiswerts.');
 return {type:raw.type==='ko'?'ko':'factor',factor,barrier,ratio,scenarios:report.simulation.bands.at(-1),ko_distance:raw.type==='ko'?Math.abs(price-barrier)/price:null,warning:'Vereinfachte Basiswert-Sensitivität. Totalverlust bei KO, Gaps und Pfadabhängigkeit; keine Produktbewertung. Spread, Finanzierung, Laufzeit und FX gesondert prüfen.'};
}
