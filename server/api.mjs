import {VERSION,AppError,assert,uuid,number,day,text,securityInput,positionInput,widgetInput,portfolio,searchLocal} from '../web/modules/domain.mjs';
import {normalizeBars,analyze} from '../web/modules/analysis.mjs';
import {advancePaper} from '../web/modules/paper.mjs';
import {loadMarket,resolveSecurity,aiEnabled,askAi} from './providers.mjs';
import {discoverNews,newsAssessment,EXPERT_LINKS} from './sources.mjs';
import {validateManualUrls,loadManualSources} from './manual-sources.mjs';
import {legacyBundle} from './legacy.mjs';
export function createApi({authenticate,db,getEnv=()=>'',fetchImpl=fetch,getPage=async()=>null,now=()=>new Date()}){
 const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-cron-secret','Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'};
 return async req=>{
  const warnings=[];const reply=(body,status=200)=>new Response(JSON.stringify({...body,...(warnings.length?{warnings:[...(body.warnings||[]),...warnings]}:{} )}),{status,headers:cors});if(req.method==='OPTIONS')return reply({ok:true});if(req.method!=='POST')return reply({error:'POST erforderlich.'},405);
  let owner,jobId;
  try{
   const raw=await req.text();assert(raw.length<=800000,'Anfrage zu groß.',413);let body;try{body=JSON.parse(raw);}catch{throw new AppError('Ungültiges JSON.',400);}assert(body&&typeof body==='object'&&!Array.isArray(body),'JSON-Objekt erforderlich.',400);
   const cron=body.action==='monitor'&&!!getEnv('CRON_SECRET')&&req.headers.get('x-cron-secret')===getEnv('CRON_SECRET');
   if(body.action==='monitor')assert(cron,'Cron-Autorisierung erforderlich.',401);
   if(!cron){owner=await authenticate(req);assert(uuid(owner),'Anmeldung erforderlich.',401);}
   const filter={user_id:owner},requestId=()=>{assert(uuid(body.request_id),'Eindeutige Anfragekennung erforderlich.',400);return body.request_id;};
   const own=async id=>{assert(uuid(id),'Wertpapierkennung ungültig.',400);const a=await db.one('inv_securities',{...filter,id});assert(a,'Eigenes Wertpapier nicht gefunden.',404);return a;};
   const manual=()=>assert(body.manual===true,'Diese Funktion ausdrücklich manuell starten.',400);
   const mutate=(action,data)=>db.rpc('inv_mutate',{p_user_id:owner,p_action:action,p_data:data,p_request_id:requestId()});
   const budget=(kind,max=10,seconds=30)=>db.rpc('inv_budget',{p_user_id:/^(gemini|market:)/.test(kind)?'00000000-0000-0000-0000-000000000000':owner,p_kind:kind,p_max:max,p_seconds:seconds});
   const readBars=async a=>(await db.all('inv_bars',{user_id:a.user_id,security_id:a.id},{order:'date'})).map(b=>({...b,open:Number(b.open),high:Number(b.high),low:Number(b.low),close:Number(b.close),volume:Number(b.volume)}));
   const readBase=async(userId=owner)=>{const f={user_id:userId},[securities,positions,reports,snapshots,paper]=await Promise.all([db.all('inv_securities',f),db.all('inv_positions',f),db.all('inv_reports',f,{order:'created_at'}),db.all('inv_snapshots',f,{order:'date'}),db.one('inv_paper',f)]);return {securities,positions,reports,snapshots,paper:paper?.state||null,paper_version:Number(paper?.version||0)};};
   const snapshot=async()=>{try{const data=await readBase();for(const group of portfolio(data,now()).groups)if(group.value!==null)await db.upsert('inv_snapshots',{user_id:owner,currency:group.currency,date:now().toISOString().slice(0,10),value:group.value,cost:group.cost,missing:group.missing},'user_id,currency,date');return null;}catch{const message='Änderung gespeichert. Depotverlauf konnte noch nicht ergänzt werden.';warnings.push(message);return message;}};
   const market=async(asset,source)=>{try{const data=await loadMarket(asset,{source,confirmed:body.source_confirmed===true,fetchImpl,getEnv,now:now(),reserve:()=>budget('market:'+source,['eodhd','alpha'].includes(source)?6:10,60)});assert(data.bars.length,'Keine abgeschlossenen Kurse gefunden.',502);await db.rpc('inv_mutate',{p_user_id:owner,p_action:'bars',p_data:{security_id:asset.id,bars:data.bars,source:data.source},p_request_id:crypto.randomUUID()});return data.bars;}catch(e){await db.rpc('inv_mutate',{p_user_id:owner,p_action:'attempt',p_data:{security_id:asset.id,attempt:{status:'failed',at:now().toISOString(),message:e instanceof AppError?e.message:'Kursquelle nicht erreichbar oder Antwort unlesbar. Gespeicherte Werte bleiben erhalten.'}},p_request_id:crypto.randomUUID()});throw e;}};
   let remainingDiscovery=cron?3:1,newsRows;
   const newsFor=async(asset,research=false)=>{
    newsRows??=db.optional('market_news',{is_published:true}, {order:'published_at',ascending:false,limit:400,since:{column:'published_at',value:new Date(now().getTime()-14*86400000).toISOString()}});const rows=await newsRows,existing=newsAssessment(asset,rows,now()),cached=await db.one('inv_cache',{user_id:asset.user_id,key:'news:'+asset.id});
    let found=cached&&Date.parse(cached.expires_at)>now().getTime()?cached.value:null;
    if(research&&!found&&remainingDiscovery>0){remainingDiscovery--;found=await discoverNews(asset,{fetchImpl,now:now()});await db.upsert('inv_cache',{user_id:asset.user_id,key:'news:'+asset.id,value:found,expires_at:new Date(now().getTime()+(found.status==='success'?6:1)*3600000).toISOString()},'user_id,key');}
    return {items:[...new Map([...existing,...(found?.sources||[])].map(r=>[r.url||r.source_url,r])).values()].slice(0,24),retrieval:found||{status:'not_run'},at:now().toISOString()};
   };
   if(body.action==='health'){await db.all('inv_securities',filter);const monitor=await db.rpc('inv_monitor_status',{});return reply({ok:true,version:VERSION,gemini:aiEnabled(getEnv),eodhd:!!getEnv('EODHD_API_TOKEN'),alpha:!!getEnv('ALPHAVANTAGE_API_KEY'),manual_analysis:true,monitor,cron_secret_configured:!!getEnv('CRON_SECRET')});}
   if(body.action==='overview'){
    const data=await readBase(),series={};assert(data.securities.length<=200,'Mehr als 200 Wertpapiere: Datenabruf aufteilen.',413);
    for(const a of data.securities){const rows=await readBars(a);series[a.id]=rows.map(b=>({date:b.date,value:b.close}));}
    const latest=[...new Map(data.reports.map(r=>[r.security_id,r])).values()];return reply({...data,reports:latest,series,version:VERSION});
   }
   if(body.action==='detail'){const a=await own(body.security_id);const [bars,reports,messages,events]=await Promise.all([readBars(a),db.all('inv_reports',{...filter,security_id:a.id},{order:'created_at'}),db.all('inv_messages',{...filter,security_id:a.id},{order:'created_at'}),db.all('inv_events',{...filter,security_id:a.id},{order:'created_at'})]);return reply({asset:a,bars,reports,messages,events,expert_links:EXPERT_LINKS});}
   if(body.action==='search'){manual();const query=text(body.query,80),local=searchLocal(query,await db.all('inv_securities',filter));if(local.length)return reply({candidates:local,source:'Gespeichert / Stammdatenvorschlag'});return reply(await resolveSecurity(query,{fetchImpl,venue:body.venue||'XETRA',reserve:()=>budget('lookup',12,15)}));}
   if(body.action==='trigger'){
    assert(uuid(body.trigger_id||body.news_id),'Triggerkennung ungültig.',400);let row;
    if(body.trigger_id)row=(await db.optional('signal_news_triggers',{...filter,id:body.trigger_id}))[0];
    else{const n=(await db.optional('market_news',{id:body.news_id,is_published:true}))[0];if(n)row={news_id:n.id,news_title:n.title,news_published_at:n.published_at,source_url:n.source_url,symbols:n.symbols};}
    assert(row,'TRIGGER KI nicht verfügbar oder gehört zu einer anderen Anmeldung.',404);return reply({trigger:row});
   }
   if(body.action==='security'){manual();return reply({asset:await mutate('security',securityInput(body.security))});}
   if(body.action==='position'){manual();const input=positionInput(body.position,now());await own(input.security_id);if(input.id){const existing=await db.one('inv_positions',{...filter,id:input.id});assert(existing&&existing.security_id===input.security_id,'Eigener Bestandsposten nicht gefunden.',404);if(existing.needs_review&&!input.close)assert(body.position.review_confirmed===true,'Aktie/ETF Long und korrigierte Bestandsdaten ausdrücklich bestätigen.');}const result=await mutate('position',input);await snapshot();return reply({position:result});}
   if(['watch','archive','restore','news_toggle'].includes(body.action)){
    manual();const asset=await own(body.security_id);if(body.action==='archive')assert(body.confirmed===true,'Archivieren und Ausbuchen bestätigen.');
    const result=await mutate(body.action,{security_id:asset.id,watched:body.watched===true,enabled:body.enabled===true,confirmed:body.confirmed===true});await snapshot();return reply({asset:result});
   }
   if(body.action==='widget'){manual();const asset=await own(body.security_id);return reply({asset:await mutate('widget',{security_id:asset.id,widget:widgetInput(asset,body.widget)})});}
   if(body.action==='manual_quote'){manual();const a=await own(body.security_id),quote=body.clear===true?{}:{price:number(body.price,{min:1e-8}),date:day(body.date,now()),source:'manual'};const asset=await mutate('manual_quote',{security_id:a.id,quote});await snapshot();return reply({asset});}
   if(body.action==='bars'){manual();const a=await own(body.security_id);assert(body.confirmed===true,'Identität und Währung der CSV bestätigen.');const bars=normalizeBars(body.bars,now());assert(bars.length,'CSV enthält keine Tageskerzen.');const asset=await mutate('bars',{security_id:a.id,bars,source:'CSV · bestätigt'});await snapshot();return reply({asset,count:bars.length});}
   if(body.action==='market'){manual();const a=await own(body.security_id),bars=await market(a,body.source);await snapshot();return reply({count:bars.length});}
   if(body.action==='job'){const job=await db.one('inv_jobs',{...filter,id:requestId()});assert(job,'Bearbeitung noch nicht angelegt.',404);return reply({job});}
   if(body.action==='analysis'||body.action==='chat'){
    manual();const asset=await own(body.security_id);assert(!asset.archived_at,'Archivierten Wert zuerst wiederherstellen.');const requested=requestId();
    const job=await db.rpc('inv_claim_job',{p_user_id:owner,p_security_id:asset.id,p_id:requested,p_kind:body.action});
    if(job.status!=='running')return reply({job});
    assert(job.claimed===true,'Bearbeitung läuft bereits. Status wird aktualisiert.',409);jobId=requested;
    await db.update('inv_jobs',{...filter,id:jobId},{phase:body.action==='analysis'?'Quellen auswerten':'Gespräch vorbereiten'});
    const reports=await db.all('inv_reports',{...filter,security_id:asset.id},{order:'created_at'}),report=body.report_id?reports.find(r=>r.id===body.report_id):reports.at(-1);if(body.report_id)assert(report,'Eigener Bericht für diesen Wert nicht gefunden.',404);
    if(body.action==='chat'){
     const question=text(body.question,5000);assert(question,'Frage eingeben.');assert(aiEnabled(getEnv),'Gemini ist nicht freigegeben. Frage als Notiz speichern.',503);assert(await budget('gemini',6,60),'Eigenes KI-Limit erreicht. Notizen bleiben verfügbar.',429);
     const messages=await db.all('inv_messages',{...filter,security_id:asset.id},{order:'created_at'}),answer=await askAi({question,report,messages,asset},{getEnv,fetchImpl});
     return reply({job:await db.rpc('inv_finish_job',{p_user_id:owner,p_id:jobId,p_result:{...answer,question,report_id:report?.id||null},p_error:null})});
    }
    const options=body.options||{},urls=validateManualUrls(options.urls||[]);let bars=await readBars(asset);if(body.source&&body.source!=='stored')bars=await market(asset,body.source);
    const news=await newsFor(asset,options.research!==false),ownSources=await loadManualSources({company:asset.name,symbol:asset.symbol,manual_urls:urls},{getPage,now:now()});
    const holdings=await db.all('inv_positions',{...filter,security_id:asset.id});asset.quantity=holdings.filter(p=>!p.closed_at).reduce((s,p)=>s+Number(p.quantity||0),0);
    await db.update('inv_jobs',{...filter,id:jobId},{phase:'Szenarien berechnen'});
    const manualNews=ownSources.sources.filter(s=>s?.retrieval_status==='read').map(s=>({...s,risk:/gewinnwarn|profit warning|insolvenz|default|bilanzfälsch/i.test(ownSources.texts[s.id]||'')?'high':'unassessed'}));
    const result=analyze({asset,bars,news:[...news.items,...manualNews],sources:[...news.items,...ownSources.sources].filter(Boolean),previous:reports.slice(-5),options,now:now()});result.limitations.push(...ownSources.warnings);result.news_retrieval=news.retrieval;result.manual_sources_read=manualNews.length;
    const messages=await db.all('inv_messages',{...filter,security_id:asset.id},{order:'created_at'});result.conversation_context=messages.slice(-10).map(m=>({id:m.id,date:m.created_at,role:m.role,content:m.content.slice(0,1500)}));
    if(uuid(options.trigger_id)){const trigger=(await db.optional('signal_news_triggers',{...filter,id:options.trigger_id}))[0];assert(trigger&&trigger.symbols?.includes(asset.symbol),'Trigger gehört nicht zu diesem Wert.',422);result.trigger_context={id:trigger.id,title:trigger.news_title,date:trigger.news_published_at,url:trigger.source_url,reason:trigger.reason};}
    const finished=await db.rpc('inv_finish_job',{p_user_id:owner,p_id:jobId,p_result:result,p_error:null});await snapshot();return reply({job:finished,result});
   }
   if(body.action==='note'){manual();const a=await own(body.security_id);assert(text(body.content,12000),'Notiz ist leer.');return reply({message:await mutate('note',{security_id:a.id,content:text(body.content,12000),report_id:body.report_id||null})});}
   if(body.action==='news'){
    manual();const a=await own(body.security_id),result=await newsFor(a,true),latest=result.items.map(n=>n.published_at).filter(Boolean).sort().at(-1)||null;
    await db.update('inv_securities',filter.id?filter:{...filter,id:a.id},{news:{...result,latest_at:latest,status:result.items.some(n=>n.risk==='high')?'risk':'reviewed'}});return reply(result);
   }
   if(body.action==='monitor'){
    const assets=(await db.all('inv_securities',{}, {order:'created_at'})).filter(a=>a.news_enabled&&!a.archived_at).sort((a,b)=>(a.news?.at||'').localeCompare(b.news?.at||'')).slice(0,40),results=[];
    for(const a of assets){const result=await newsFor(a,true),latest=result.items.map(n=>n.published_at).filter(Boolean).sort().at(-1)||null;await db.update('inv_securities',{user_id:a.user_id,id:a.id},{news:{...result,latest_at:latest,status:result.items.some(n=>n.risk==='high')?'risk':'reviewed'}});results.push({security_id:a.id,count:result.items.length});}
    for(const user of [...new Set(assets.map(a=>a.user_id))].slice(0,3)){const data=await readBase(user);if(!data.paper)continue;const bars={};for(const a of data.securities)bars[a.id]=await readBars(a);const next=advancePaper(data.paper,data.securities,data.reports,bars,now());try{await db.rpc('inv_mutate',{p_user_id:user,p_action:'paper',p_data:{state:next,expected_version:data.paper_version},p_request_id:crypto.randomUUID()});}catch{warnings.push('Ein paralleler Modellkontolauf wurde nicht überschrieben.');}}return reply({ok:true,results});
   }
   if(body.action==='import_legacy'){manual();assert(body.confirmed===true,'Übernahme bestätigen.');const bundle=await legacyBundle(db,owner,now()),result=await db.rpc('inv_import',{p_user_id:owner,p_bundle:bundle});await snapshot();return reply(result);}
   if(body.action==='legacy_repair'){
    manual();assert(body.confirmed===true&&['investment_assets','depot_positions','trade_plans'].includes(body.source)&&uuid(body.old_id),'Alte Zuordnung und Identität bestätigen.');const a=await own(body.security_id),old=(await db.optional(body.source,{...filter,id:body.old_id}))[0];assert(old,'Eigener Altbestand nicht gefunden.',404);
    await db.rpc('inv_import',{p_user_id:owner,p_bundle:{securities:[],positions:[],reports:[],messages:[],bars:[],snapshots:[],warnings:[],unresolved:[],mappings:[{source:body.source,old_id:body.old_id,new_id:a.id}]}});
    const bundle=await legacyBundle(db,owner,now()),result=await db.rpc('inv_import',{p_user_id:owner,p_bundle:bundle});await snapshot();return reply(result);
   }
   if(body.action==='paper'){
    manual();const data=await readBase(),bars={};for(const a of data.securities)bars[a.id]=await readBars(a);const state=advancePaper(data.paper,data.securities,data.reports,bars,now());return reply({paper:await mutate('paper',{state,expected_version:data.paper_version})});
   }
   if(body.action==='export'){manual();const data=await readBase();const [messages,bars,events]=await Promise.all([db.all('inv_messages',filter),db.all('inv_bars',filter,{order:'date'}),db.all('inv_events',filter,{order:'created_at'})]);return reply({schema:VERSION,exported_at:now().toISOString(),...data,messages,bars,events});}
   throw new AppError('Unbekannte Aktion.',400);
  }catch(e){if(owner&&jobId)try{await db.rpc('inv_finish_job',{p_user_id:owner,p_id:jobId,p_result:null,p_error:text(e.message,500)});}catch{}
   return reply({ok:false,error:e instanceof AppError?e.message:'Verarbeitung fehlgeschlagen. Daten bleiben erhalten; Serverprotokoll und Einrichtung prüfen.',version:VERSION},e instanceof AppError?e.status:500);
  }
 };
}
