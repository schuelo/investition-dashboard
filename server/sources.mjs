import {assert,text} from '../web/modules/domain.mjs';
export function canonicalUrl(value){try{const u=new URL(String(value||''));if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port||!u.hostname.includes('.')||/(^localhost$|\.local$|\.internal$|^\d+\.\d+\.\d+\.\d+$|:)/i.test(u.hostname))return null;u.hash='';for(const k of [...u.searchParams.keys()])if(/^(utm_|fbclid$|gclid$)/i.test(k))u.searchParams.delete(k);return u.href.length<=1800?u.href:null;}catch{return null;}}
export function normalizeSource(row,now=new Date()){
 const url=canonicalUrl(row.url||row.source_url||row.canonical_url);if(!url)return null;let hash=2166136261;for(const c of url)hash=Math.imul(hash^c.charCodeAt(0),16777619);
 return {...row,id:'source-'+(hash>>>0).toString(16),url,title:text(row.title,300),source:text(row.source||row.source_name||new URL(url).hostname,120),excerpt:text(row.excerpt,300).split(/\s+/).slice(0,25).join(' '),retrieved_at:now.toISOString(),content_status:row.content_status||'metadata',retrieval_status:row.retrieval_status||'metadata',rights:'Link/Metadaten; kurzer Auszug, kein gespeicherter Volltext.'};
}
export async function boundedText(response,max=1000000){
 assert(response.ok,'Quelle meldet HTTP '+response.status+'.',502);assert(Number(response.headers.get('content-length')||0)<=max,'Quellenantwort zu groß.',502);
 const reader=response.body.getReader(),parts=[];let length=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;assert(length<=max,'Quellenantwort zu groß.',502);parts.push(value);}}finally{await reader.cancel();}
 const out=new Uint8Array(length);let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return new TextDecoder().decode(out);
}
const decode=s=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').trim();
export function parseRss(xml,now=new Date()){
 const list=[];for(const item of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){if(list.length>=30)break;const tag=k=>decode(item[1].match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+k+'>','i'))?.[1]||'');const url=tag('link'),title=tag('title'),stamp=Date.parse(tag('pubDate'));if(!url||!title||!Number.isFinite(stamp)||stamp>now)continue;const row=normalizeSource({url,title,published_at:new Date(stamp).toISOString(),source:tag('source'),content_status:'metadata'},now);if(row)list.push(row);}return list;
}
export function newsAssessment(asset,rows,now=new Date()){
 const exact=new RegExp('(?:^|[^a-z0-9])'+asset.symbol.split('.')[0].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:$|[^a-z0-9])','i');
 const relevant=rows.filter(r=>Date.parse(r.published_at)>=now.getTime()-14*86400000&&Date.parse(r.published_at)<=now.getTime()&&(r.symbols?.includes(asset.symbol)||asset.name.length>2&&String(r.title).toLowerCase().includes(asset.name.toLowerCase())||exact.test(String(r.title))));
 return relevant.slice(0,20).map(r=>({...r,risk:/gewinnwarn|profit warning|insolvenz|bilanzfälsch|default|pleite/i.test(r.title)||r.impact==='hoch'&&r.sentiment==='negativ'?'high':'unassessed'}));
}
export async function discoverNews(asset,{fetchImpl=fetch,now=new Date()}={}){
 const u=new URL('https://news.google.com/rss/search');u.search=new URLSearchParams({q:asset.name+' when:7d',hl:'de',gl:'DE',ceid:'DE:de'}).toString();
 try{const response=await fetchImpl(u.href,{redirect:'error',signal:AbortSignal.timeout(7000)}),rows=parseRss(await boundedText(response),now);return {status:'success',at:now.toISOString(),sources:rows};}catch{return {status:'failed',at:now.toISOString(),sources:[],error:'Öffentliche Newsrecherche nicht erreichbar. Vorhandene Fundstellen behalten ihren Stand.'};}
}
export const EXPERT_LINKS=[{name:'Unternehmensmeldungen / SEC EDGAR',url:'https://www.sec.gov/edgar/search/'},{name:'Bewertungsgrundlagen / Damodaran',url:'https://pages.stern.nyu.edu/~adamodar/'},{name:'Risikoperspektiven / Oaktree',url:'https://www.oaktreecapital.com/insights/memos'},{name:'Makrodaten / FRED',url:'https://fred.stlouisfed.org/'}];
