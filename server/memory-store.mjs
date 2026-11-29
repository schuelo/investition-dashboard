// Demonstration/test adapter only. Production uses PostgreSQL and its transactional RPCs.
export function memoryStore(initial={},onChange=()=>{}){
 const tables=structuredClone(initial),requests=[],now=()=>new Date().toISOString();
 for(const p of tables.inv_positions||[])if(!p.id)p.id=crypto.randomUUID();
 const rows=t=>tables[t]||=[],matches=(r,f)=>Object.entries(f).every(([k,v])=>r[k]===v);
 const store={tables,requests,
  async all(table,filter={},opts={}){return structuredClone(rows(table).filter(r=>matches(r,filter)).sort((a,b)=>String(a[opts.order||'id']||'').localeCompare(String(b[opts.order||'id']||''))*(opts.ascending===false?-1:1)));},
  async optional(...args){return this.all(...args);},async one(table,filter){return structuredClone(rows(table).find(r=>matches(r,filter))||null);},
  async update(table,filter,data){const found=rows(table).filter(r=>matches(r,filter));for(const r of found)Object.assign(r,structuredClone(data));onChange(tables);return structuredClone(found);},
  async upsert(table,data,conflict){const found=rows(table).find(r=>conflict.split(',').every(k=>r[k]===data[k]));if(found)Object.assign(found,structuredClone(data));else rows(table).push({id:crypto.randomUUID(),...structuredClone(data)});onChange(tables);return data;},
  async rpc(name,p){requests.push({name,args:structuredClone(p)});const owner=p.p_user_id;
   if(name==='inv_monitor_status')return {configured:false,active:false,demo:true};
   if(name==='inv_budget'){const today=now().slice(0,10),key=owner+'|'+p.p_kind+'|'+today,r=rows('inv_limits').find(r=>r.key===key);if(r&&(r.calls>=p.p_max||Date.now()-Date.parse(r.last_at)<p.p_seconds*1000))return false;if(r){r.calls++;r.last_at=now();}else rows('inv_limits').push({key,calls:1,last_at:now()});onChange(tables);return true;}
   if(name==='inv_claim_job'){
    const a=rows('inv_securities').find(a=>a.id===p.p_security_id&&a.user_id===owner&&!a.archived_at);if(!a)throw Error('Own security required');
    const existing=rows('inv_jobs').find(j=>j.id===p.p_id);if(existing){if(existing.user_id!==owner||existing.security_id!==a.id)throw Error('Foreign job');return {...existing,claimed:false};}
    if(rows('inv_jobs').some(j=>j.user_id===owner&&j.security_id===a.id&&j.status==='running'&&Date.now()-Date.parse(j.started_at)<120000))throw Error('Already running');
    const j={id:p.p_id,user_id:owner,security_id:a.id,kind:p.p_kind,status:'running',phase:'Daten prüfen',started_at:now()};rows('inv_jobs').push(j);onChange(tables);return {...j,claimed:true};
   }
   if(name==='inv_finish_job'){
    const j=rows('inv_jobs').find(j=>j.id===p.p_id&&j.user_id===owner);if(!j)throw Error('Own job missing');if(j.status!=='running')return {...j};
    if(!p.p_error&&j.kind==='analysis'){const r={id:crypto.randomUUID(),user_id:owner,security_id:j.security_id,result:p.p_result,created_at:now(),legacy:false};rows('inv_reports').push(r);j.result_id=r.id;}
    if(!p.p_error&&j.kind==='chat')for(const[role,content]of [['user',p.p_result.question],['assistant',p.p_result.answer]])rows('inv_messages').push({id:crypto.randomUUID(),user_id:owner,security_id:j.security_id,report_id:p.p_result.report_id,role,content,created_at:now(),meta:{provider:p.p_result.provider,model:p.p_result.model}});
    Object.assign(j,{status:p.p_error?'failed':'success',error:p.p_error,phase:p.p_error?'Fehlgeschlagen':'Gespeichert',finished_at:now()});onChange(tables);return structuredClone(j);
   }
   if(name==='inv_import'){let counts={};for(const[type,table]of [['securities','inv_securities'],['positions','inv_positions'],['reports','inv_reports'],['messages','inv_messages'],['bars','inv_bars']]){counts[type]=0;for(const r of p.p_bundle[type]||[]){if(rows(table).some(old=>old.id===r.id||type==='bars'&&old.security_id===r.security_id&&old.date===r.date))continue;rows(table).push({...r,user_id:owner});counts[type]++;}}onChange(tables);return {...counts,warnings:p.p_bundle.warnings};}
   if(name!=='inv_mutate')throw Error('Unknown RPC');
   const d=p.p_data,action=p.p_action,prior=rows('inv_requests').find(r=>r.user_id===owner&&r.id===p.p_request_id);if(prior){if(prior.action!==action||JSON.stringify(prior.input)!==JSON.stringify(d))throw Error('Request identity mismatch');return structuredClone(prior.result);}
   let a,result;if(action!=='security'&&action!=='paper'){a=rows('inv_securities').find(a=>a.user_id===owner&&a.id===d.security_id);if(!a)throw Error('Own security required');if(a.archived_at&&action!=='restore')throw Error('Archived');}
   if(action==='security'){a=rows('inv_securities').find(a=>a.user_id===owner&&a.symbol===d.symbol&&a.currency===d.currency);if(a&&a.isin&&d.isin&&a.isin!==d.isin)throw Error('Identity conflict');if(!a){a={id:crypto.randomUUID(),user_id:owner,watched:true,news_enabled:true,quote:{},manual_quote:{},news:{},widget:{},...d};rows('inv_securities').push(a);}else Object.assign(a,{watched:true,archived_at:null});result=a;}
   if(action==='position'){
    let pos=d.id&&rows('inv_positions').find(p=>p.id===d.id&&p.user_id===owner&&p.security_id===a.id);if(d.id&&!pos)throw Error('Own position required');const before=pos?structuredClone(pos):null;
    if(d.close){if(!pos)throw Error('Position missing');pos.closed_at=now();}else if(pos)Object.assign(pos,{quantity:d.quantity,entry:d.entry,opened_on:d.opened_on,closed_at:null,needs_review:false});else{pos={...d,id:crypto.randomUUID(),user_id:owner,created_at:now()};rows('inv_positions').push(pos);}
    a.position_changed_at=now();rows('inv_events').push({id:crypto.randomUUID(),user_id:owner,security_id:a.id,kind:'Bestand',data:{before,after:structuredClone(pos)},created_at:now()});result=pos;
   }
   if(action==='watch'){a.watched=d.watched;result=a;}if(action==='news_toggle'){a.news_enabled=d.enabled;result=a;}
   if(action==='archive'){if(!d.confirmed)throw Error('Confirmation required');a.archived_at=now();a.watched=false;for(const p of rows('inv_positions').filter(p=>p.security_id===a.id&&p.user_id===owner&&!p.closed_at))p.closed_at=now();result=a;}
   if(action==='restore'){a.archived_at=null;a.watched=true;result=a;}
   if(action==='widget'){a.widget=d.widget;result=a;}if(action==='manual_quote'){a.manual_quote=d.quote;result=a;}if(action==='attempt'){a.attempt=d.attempt;result=a;}
   if(action==='bars'){for(const b of d.bars)await this.upsert('inv_bars',{user_id:owner,security_id:a.id,...b,source:d.source},'user_id,security_id,date');const last=d.bars.toSorted((a,b)=>a.date.localeCompare(b.date)).at(-1);if(last&&(!a.quote?.date||a.quote.date<=last.date))a.quote={price:last.close,date:last.date,source:d.source};a.attempt={status:'success',at:now()};result=a;}
   if(action==='note'){result={id:crypto.randomUUID(),user_id:owner,security_id:a.id,report_id:d.report_id||null,role:'note',content:d.content,created_at:now()};rows('inv_messages').push(result);}
   if(action==='paper'){const current=rows('inv_paper').find(r=>r.user_id===owner);if((current?.version||0)!==d.expected_version)throw Error('Modellkonto zwischenzeitlich geändert. Neu laden.');await this.upsert('inv_paper',{user_id:owner,state:d.state,version:(current?.version||0)+1},'user_id');result=d.state;}
   if(!result)throw Error('Unknown action');rows('inv_requests').push({id:p.p_request_id,user_id:owner,action,input:structuredClone(d),result:structuredClone(result)});onChange(tables);return structuredClone(result);
  }
 };return store;
}
