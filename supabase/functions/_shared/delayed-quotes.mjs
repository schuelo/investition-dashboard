import {validIsin} from './chart-display.mjs';
export const DELAYED_PROVIDERS={xetra:{prefix:'DETR-posttrade',mic:'XETR',label:'Xetra · Deutsche Börse'},frankfurt:{prefix:'DFRA-posttrade',mic:'XFRA',label:'Frankfurt · Deutsche Börse'}};
const base='https://mfs.deutsche-boerse.com',minute=60000;
export function validateDelayedSettings(asset,raw){
 const provider=raw?.provider||'xetra',isin=String(raw?.isin||'').trim().toUpperCase(),known=asset.config?.isin||'';
 if(!DELAYED_PROVIDERS[provider]||asset.currency!=='EUR'||!validIsin(isin)||known&&known!==isin)throw Error('Offizielle Bewertung: unterstützten Handelsplatz, gleiche gültige ISIN und EUR auswählen.');
 if(raw.confirmed!==true||raw.terms_confirmed!==true||typeof raw.enabled!=='boolean')throw Error('Wertpapier, abweichenden Bewertungsplatz und private Nutzung nach den Quellenbedingungen bestätigen.');
 return {provider,isin,currency:'EUR',mic:DELAYED_PROVIDERS[provider].mic,enabled:raw.enabled,confirmed:true,terms_confirmed:true};
}
export function delayedValuation(asset,now=new Date()){
 const s=asset?.delayed_settings;
 try{validateDelayedSettings(asset,s);}catch{return null;}
 const q=asset?.delayed_quote;
 if(!s?.enabled||!s.confirmed||!s.terms_confirmed||!q||q.isin!==s.isin||q.currency!==asset.currency||q.mic!==s.mic||q.provider!==s.provider||!Number.isFinite(q.price)||q.price<=0||!Number.isFinite(Date.parse(q.price_at))||Date.parse(q.price_at)>now.getTime())return null;
 const age=Math.max(0,now.getTime()-Date.parse(q.price_at));
 const latestFailure=['failed','no_match'].includes(asset.delayed_status?.status);
 return {price:q.price,currency:q.currency,provider:q.provider,price_date:q.price_at.slice(0,10),price_at:q.price_at,status:latestFailure?'stale':age<=90*minute?'current':'stale',source:DELAYED_PROVIDERS[s.provider].label+' · mindestens 15 Min. verzögert',delayed:true,mic:q.mic,isin:q.isin,file:q.file};
}
export function delayedNeedsReview(asset,now=new Date()){
 const q=delayedValuation(asset,now);return !!q&&Number.isFinite(asset?.state?.price)&&q.price!==asset.state.price&&Date.parse(q.price_at)>Date.parse(asset.checked_at||asset.analysis_at||'');
}
export function selectDelayedFiles(list,provider,limit=6){
 const prefix=DELAYED_PROVIDERS[provider]?.prefix;if(!prefix||!Array.isArray(list?.CurrentFiles))throw Error('Dateiverzeichnis hat ein unbekanntes Format.');
 return [...new Set(list.CurrentFiles.filter(n=>typeof n==='string'&&new RegExp('^'+prefix+'-\\d{4}-\\d{2}-\\d{2}T\\d{2}_\\d{2}\\.json\\.gz$').test(n)))].sort().reverse().slice(0,limit);
}
export function parseDelayedTrades(text,settings,{now=new Date(),file=''}={}){
 const wanted=new Map(settings.map(s=>[s.isin+'|'+s.mic+'|'+s.currency,s])),quotes=new Map();let rejected=0,records=0;
 for(const line of text.split(/\r?\n/)){
  if(!line.trim())continue;if(++records>50000||line.length>24000)throw Error('Kursdatei überschreitet das sichere Verarbeitungsbudget.');
  let r;try{r=JSON.parse(line);}catch{throw Error('Kursdatei enthält ungültige JSON-Daten.');}
  if(typeof r.instrumentIdentificationCode!=='string'||typeof r.priceCurrency!=='string'||typeof r.venueOfExecution!=='string'||typeof r.tradingDateAndTime!=='string'||!Object.hasOwn(r,'price'))throw Error('Offizielle Kursdatei hat ein unbekanntes Datenschema. Keine Bewertung übernommen.');
  const key=r.instrumentIdentificationCode+'|'+r.venueOfExecution+'|'+r.priceCurrency,s=wanted.get(key);if(!s)continue;
  const stamp=Date.parse(r.tradingDateAndTime),price=typeof r.price==='number'?r.price:typeof r.price==='string'&&/^\d+(?:\.\d+)?$/.test(r.price)?Number(r.price):NaN;
  const flags=Object.entries(r).filter(([k])=>/flag|indicator|modification|status/i.test(k)).map(([,v])=>String(v)).join(' ');
  if(/CANC|AMND|CORR|CANCEL|DELETE/i.test(flags))throw Error('Quellenkorrektur erkannt; kein ungeprüfter Handel für eine neue Bewertung übernommen.');
  if(!Number.isFinite(price)||price<=0||price>1e9||!Number.isFinite(stamp)||stamp>now.getTime()-15*minute||!/Z$|[+-]\d{2}:\d{2}$/.test(r.tradingDateAndTime||'')||/CANC|AMND|CORR|CANCEL|DELETE/i.test(flags)||r.priceNotation&&r.priceNotation!=='MONE'){rejected++;continue;}
  const q={provider:s.provider,isin:s.isin,currency:s.currency,mic:s.mic,price,price_at:new Date(stamp).toISOString(),file};
  const old=quotes.get(key);if(!old||stamp>Date.parse(old.price_at))quotes.set(key,q);else if(stamp===Date.parse(old.price_at)&&q.price!==old.price)quotes.set(key,{...old,ambiguous:true});
 }
 if([...quotes.values()].some(q=>q.ambiguous))throw Error('Mehrdeutige Preise zum selben Handelszeitpunkt; gespeicherte Bewertung bleibt erhalten.');
 return {quotes:[...quotes.values()],records,rejected};
}
async function boundedBody(response,limit){
 if(!response.ok)throw Error('Offizielle Kursquelle meldet HTTP '+response.status+'. Letzte gültige Bewertung bleibt erhalten.');
 if(Number(response.headers.get('content-length'))>limit)throw Error('Kursdatei überschreitet das Downloadbudget.');
 const reader=response.body?.getReader();if(!reader)throw Error('Kursantwort enthält keinen Datenstrom.');const parts=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('Kursdatei überschreitet das Downloadbudget.');}parts.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let at=0;for(const p of parts){bytes.set(p,at);at+=p.length;}return bytes;
}
export async function fetchDelayedBatch(provider,settings,{fetchImpl=fetch,now=new Date(),maxFiles=6,sample=false}={}){
 const p=DELAYED_PROVIDERS[provider];if(!p)throw Error('Kursquelle nicht freigegeben.');
 const request=async url=>{let r;try{r=await fetchImpl(url,{redirect:'manual',signal:AbortSignal.timeout(9000),headers:{Accept:'application/json,application/gzip','Cache-Control':'no-cache'},cache:'no-store'});}catch{throw Error('Offizielle Kursquelle nicht erreichbar oder Zeitlimit erreicht. Gespeicherte Daten bleiben erhalten.');}
  if(r.status===429){const raw=r.headers.get('retry-after'),seconds=raw&&/^\d+$/.test(raw)?Number(raw):null,at=seconds!==null?now.getTime()+seconds*1000:Date.parse(raw||'');const e=Error('Offizielle Kursquelle meldet HTTP 429. Anbieterpause beachten.');e.retry_after=new Date(Number.isFinite(at)&&at>now.getTime()?at:now.getTime()+30*minute).toISOString();throw e;}return r;};
 const listingBody=await boundedBody(await request(base+'/api/'+p.prefix),1500000);let listing;
 try{listing=JSON.parse(new TextDecoder().decode(listingBody));}catch{throw Error('Offizielles Dateiverzeichnis enthält kein gültiges JSON. Gespeicherte Bewertung bleibt erhalten.');}
 const sampled=sample?selectDelayedFiles(listing,provider,4000).find(n=>n.includes('T15_30.')):null;
 const files=sampled?[sampled]:selectDelayedFiles(listing,provider,maxFiles);
 const quotes=new Map();let expanded=0,compressed=0,rejected=0,scanned=0,records=0;const began=Date.now();
 for(const file of files){
  if(Date.now()-began>35000)break;
  let res=await request(base+'/api/download/'+file+'?request_at='+now.getTime());
  if([301,302,303,307,308].includes(res.status)){
   let u;try{u=new URL(res.headers.get('location')||'',base);}catch{throw Error('Ungültige Weiterleitung der offiziellen Kursquelle.');}
   if(u.protocol!=='https:'||u.hostname!=='storage.googleapis.com'||u.username||u.password)throw Error('Nicht freigegebene Weiterleitung der offiziellen Kursquelle.');
   res=await request(u.href);
  }
  let bytes=await boundedBody(res,1200000);scanned++;compressed+=bytes.length;
  if(compressed>5000000)throw Error('Gesamtes Kurs-Downloadbudget erreicht.');
  if(bytes[0]===31&&bytes[1]===139){const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));bytes=await boundedBody(new Response(stream),8000000-expanded);}
  expanded+=bytes.length;if(expanded>8000000)throw Error('Entpacktes Datenvolumen überschreitet das Budget.');
  const parsed=parseDelayedTrades(new TextDecoder().decode(bytes),settings,{now,file});rejected+=parsed.rejected;records+=parsed.records;
  for(const q of parsed.quotes){const key=q.isin+'|'+q.mic;const old=quotes.get(key);if(old&&q.price_at===old.price_at&&q.price!==old.price)throw Error('Mehrdeutige Preise in unterschiedlichen Kursdateien. Gespeicherte Bewertung bleibt erhalten.');if(!old||q.price_at>old.price_at)quotes.set(key,q);}
  if(settings.every(s=>quotes.has(s.isin+'|'+s.mic)))break;
 }
 return {quotes:[...quotes.values()],records_scanned:records,files_scanned:scanned,compressed_bytes:compressed,expanded_bytes:expanded,rejected,as_of:now.toISOString(),coverage:'Begrenzter Abruf der jüngsten Minutendateien. Kein Treffer bedeutet nicht, dass das Wertpapier nicht gehandelt wird.'};
}
