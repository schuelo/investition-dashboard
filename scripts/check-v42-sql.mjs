import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createDepotDatabase} from '../tests/fixtures/depot-postgres.mjs';
const db=await createDepotDatabase({withV42:false}),a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';let checks=0;
const scalar=async(q,p=[])=>Object.values((await db.query(q,p)).rows[0])[0],check=(v,m)=>{assert.ok(v,m);checks++;};
try{
 const id=await scalar("insert into investment_assets(user_id,symbol,currency,state) values($1,'SDF.XETRA','EUR','{\"price\":10,\"price_date\":\"2026-11-19\"}') returning id",[a]);
 const sql=readFileSync(new URL('../setup-v42-delayed-quotes.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
 check(await scalar('select count(*)::int from investment_assets')===1,'Asset preserved');check(await scalar("select state->>'price_date' from investment_assets where id=$1",[id])==='2026-11-19','Analysis price date preserved');
 for(const col of ['delayed_settings','delayed_quote','delayed_status','delayed_probe'])check(await scalar('select '+col+' from investment_assets where id=$1',[id])!==null,'Neutral new field '+col);
 const settings={provider:'xetra',isin:'DE000KSAG888',currency:'EUR',mic:'XETR',enabled:false,confirmed:true,terms_confirmed:true};await db.query('update investment_assets set delayed_settings=$1 where id=$2',[JSON.stringify(settings),id]);
 const quote={provider:'xetra',isin:settings.isin,currency:'EUR',mic:'XETR',price:12,price_at:'2026-11-20T12:00:00.000Z'};
 const commit=(user,config,q,status)=>scalar('select commit_delayed_quote($1,$2,$3,$4,$5)',[user,id,JSON.stringify(config),q===null?null:JSON.stringify(q),JSON.stringify(status)]);
 check(await commit(b,settings,quote,{attempted_at:'2026-11-20T12:01:00.000Z',status:'success'})===false,'Foreign owner cannot commit');
 check(await commit(a,{...settings,isin:'DE0007164600'},quote,{attempted_at:'2026-11-20T12:01:00.000Z',status:'success'})===false,'Changed identity rejects an in-flight result');
 check(await commit(a,settings,quote,{attempted_at:'2026-11-20T12:01:00.000Z',status:'success'})===true,'Real matching quote commits');
 check(await scalar("select state->>'price' from investment_assets where id=$1",[id])==='10','Valuation cannot overwrite analysis price');
 check(await scalar('select count(*)::int from investment_reviews')===0,'No automatic analysis report created');
 check(await commit(a,settings,{...quote,price:9,price_at:'2026-11-19T12:00:00.000Z'},{attempted_at:'2026-11-20T12:02:00.000Z',status:'success'})===true,'Out-of-order attempt can record status');
 check(await scalar("select delayed_quote->>'price' from investment_assets where id=$1",[id])==='12','Older trade cannot overwrite a newer trade');
 check(await commit(a,settings,null,{attempted_at:'2026-11-20T12:03:00.000Z',status:'failed'})===true,'Failure can be recorded');
 check(await scalar("select delayed_quote->>'price' from investment_assets where id=$1",[id])==='12','Failure preserves last valid valuation');
 check(await commit(a,settings,quote,{attempted_at:'2026-11-20T12:00:00.000Z',status:'success'})===false,'Late status cannot replace newer failure');
 for(const patch of [{currency:'USD'},{isin:'DE0007164600'},{mic:'XFRA'},{provider:'unknown'},{price:-1},{price_at:'2999-01-01T00:00:00Z'},{}]){
  const q=Object.keys(patch).length?{...quote,...patch}:{};await assert.rejects(()=>commit(a,settings,q,{attempted_at:'2026-11-20T12:04:00.000Z',status:'success'}));checks++;
 }
 check(await scalar('select reserve_delayed_poll($1,$2)',[a,'xetra'])===true,'First poll allowed');check(await scalar('select reserve_delayed_poll($1,$2)',[a,'xetra'])===false,'Immediate repeat denied');
 await db.query("update investment_delayed_polls set last_at=now()-interval '11 minutes',calls=96 where user_id=$1",[a]);check(await scalar('select reserve_delayed_poll($1,$2)',[a,'xetra'])===false,'Daily budget enforced');
 check(await scalar('select reserve_delayed_poll($1,$2)',[b,'xetra'])===true,'Owner quota is isolated');check(await scalar('select reserve_delayed_poll($1,$2)',[a,'unknown'])===false,'Unknown providers rejected');
 await db.exec('set role authenticated;');
 for(const f of ['reserve_delayed_poll(uuid,text)','commit_delayed_quote(uuid,uuid,jsonb,jsonb,jsonb)','configure_delayed_settings(uuid,uuid,jsonb)','delayed_scheduler_status()'])check(await scalar("select has_function_privilege(current_user,$1,'EXECUTE')",[f])===false,'No public write/poll RPC');
 check(await scalar("select has_table_privilege(current_user,'investment_delayed_polls','SELECT')")===false,'No quota data leakage');await db.exec('reset role;');
 const configure=(owner,s)=>scalar('select configure_delayed_settings($1,$2,$3)',[owner,id,JSON.stringify(s)]);
 check(await configure(b,settings)===null,'Foreign owner cannot change valuation settings');
 await assert.rejects(()=>configure(a,{...settings,enabled:true}));checks++;
 const probe={status:'success',checked_at:'2026-11-20T12:05:00.000Z',quote:{...quote,price:13,price_at:'2026-11-20T12:01:00.000Z'}};await db.query('update investment_assets set delayed_probe=$1 where id=$2',[JSON.stringify(probe),id]);
 check(await scalar("select delayed_quote->>'price' from investment_assets where id=$1",[id])==='12','Probe storage does not alter active valuation');
 const activated=await configure(a,{...settings,enabled:true});check(activated.delayed_quote.price===13&&activated.delayed_settings.enabled,'Explicit save promotes a matching successful probe');
 check(activated.state.price===10,'Promotion retains analysis state');
 for(const patch of [{currency:'USD'},{provider:'unknown'},{mic:'XFRA'},{confirmed:false},{terms_confirmed:false},{enabled:'true'}]){await assert.rejects(()=>configure(a,{...settings,...patch}));checks++;}
 check((await configure(a,settings)).delayed_quote.price===13,'Disabling does not delete last valid quote');
 check((await scalar('select delayed_scheduler_status()')).configured===false,'Missing quote schedule is reported');
 await db.exec(`create schema vault;create table vault.secrets(id uuid primary key default gen_random_uuid(),name text,secret text);create view vault.decrypted_secrets as select id,name,secret as decrypted_secret from vault.secrets;
 create function vault.create_secret(s text,n text,d text default '') returns uuid language plpgsql as $$declare i uuid;begin insert into vault.secrets(name,secret) values(n,s) returning id into i;return i;end$$;
 create schema cron;create table cron.job(jobid bigint generated always as identity,jobname text,schedule text,command text,active boolean default true);
 create function cron.schedule(n text,s text,c text) returns bigint language plpgsql as $$declare i bigint;begin insert into cron.job(jobname,schedule,command) values(n,s,c) returning jobid into i;return i;end$$;
 create function cron.unschedule(i bigint) returns boolean language plpgsql as $$begin delete from cron.job where jobid=i;return true;end$$;
 create schema net;create table net.requests(url text,headers jsonb,body jsonb,timeout integer);
 create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$insert into net.requests values(url,headers,body,timeout_milliseconds);select 1::bigint$$;
 insert into cron.job(jobname,schedule,command) values('existing-news','*/15 * * * *','select 1'),('existing-telegram','*/10 * * * *','select 2');`);
 const schedulerSql=readFileSync(new URL('../setup-v42-monitoring.sql',import.meta.url),'utf8').replace(/^create extension[^;]+;$/gm,'');await db.exec(schedulerSql);await db.exec(schedulerSql);
 let setup=await scalar('select ensure_investition_quotes($1)',['https://pzhfybtoyfttftgcrcxk.supabase.co']);check(setup.configured===false,'No quote schedule without an existing protected secret');
 await db.query("insert into vault.secrets(name,secret) values('investition_news_cron_secret',$1)",['test-only-secret-not-real-2026']);
 for(let i=0;i<2;i++){setup=await scalar('select ensure_investition_quotes($1)',['https://pzhfybtoyfttftgcrcxk.supabase.co']);check(setup.configured===true,'Protected secret reused');}
 check(await scalar("select count(*)::int from cron.job where jobname='investition-v42-quotes'")===1,'Exactly one quote job after repeated installation');
 check(await scalar("select count(*)::int from cron.job where jobname in ('existing-news','existing-telegram') and command in ('select 1','select 2')")===2,'Old news and Telegram commands unchanged');
 const command=await scalar("select command from cron.job where jobname='investition-v42-quotes'");check(!command.includes('test-only-secret'),'Cron text contains no plaintext secret');await db.exec(command);
 check(await scalar("select count(*)::int from net.requests where body->>'action'='monitor_quotes'")===3,'Only quote action queued');check((await scalar('select delayed_scheduler_status()')).active===true,'Actual job readiness reported');
 await db.exec('set role authenticated;');check(await scalar("select has_function_privilege(current_user,'ensure_investition_quotes(text)','EXECUTE')")===false,'Quote job configuration is service-only');await db.exec('reset role;');
 console.log('V42 SQL: '+checks+' checks passed in PostgreSQL/PGlite. No real quote, model or Telegram request.');
}finally{await db.close();}
