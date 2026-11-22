import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createDepotDatabase} from '../tests/fixtures/depot-postgres.mjs';
const db=await createDepotDatabase({withV41:false}),owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';let checks=0;
const scalar=async(q,p=[])=>Object.values((await db.query(q,p)).rows[0])[0],check=(v,m)=>{assert.ok(v,m);checks++;};
try{
 const id=await scalar("insert into investment_assets(user_id,symbol,currency,enabled,config,state,analysis_at) values($1,'SDF.XETRA','EUR',true,'{\"source\":\"eodhd\",\"refresh_minutes\":60}','{\"price\":12,\"price_date\":\"2026-10-09\"}','2026-10-10T12:00Z') returning id",[owner]);
 await db.exec("create schema cron;create table cron.job(jobname text,command text);insert into cron.job values('existing-news','unchanged'),('existing-telegram','unchanged');");
 const before=(await db.query('select state,config,analysis_at from investment_assets where id=$1',[id])).rows[0];
 const sql=readFileSync(new URL('../setup-v41-manual-analysis.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
 check(await scalar('select count(*)::int from investment_assets')===1,'Existing asset is retained');
 check(JSON.stringify((await db.query('select state,config,analysis_at from investment_assets where id=$1',[id])).rows[0])===JSON.stringify(before),'Saved prices, source, interval and analysis timestamp are unchanged');
 check(await scalar('select jsonb_typeof(chart_display) from investment_assets where id=$1',[id])==='object','Chart settings have a neutral object default');
 check(await scalar('select jsonb_typeof(news_monitor) from investment_assets where id=$1',[id])==='object','News status has a separate object default');
 check(await scalar('select chart_display from investment_assets where id=$1',[id])&&await scalar('select count(*)::int from investment_reviews')===0,'Migration does not create a report');
 check(await scalar('select enabled from investment_assets where id=$1',[id])===true,'Existing news monitoring preference is retained');
 check(await scalar('select count(*)::int from cron.job')===2,'News and Telegram schedules are retained');
 check(await scalar("select count(*)::int from cron.job where command='unchanged'")===2,'Existing cron commands are not rewritten');
 for(const column of ['chart_display','news_monitor']){await assert.rejects(()=>db.query('update investment_assets set '+column+"='[]'::jsonb where id=$1",[id]),/constraint/);checks++;}
 await db.query('update investment_assets set chart_display=$1,news_monitor=$2 where id=$3',[JSON.stringify({provider:'tradingview',symbol:'XETR:SDF',confirmed:true}),JSON.stringify({mode:'news_only',last_attempt_at:'2026-11-20T12:00:00Z'}),id]);
 check(await scalar("select chart_display->>'symbol' from investment_assets where id=$1",[id])==='XETR:SDF','Confirmed chart mapping persists independently');
 check(await scalar("select state->>'price_date' from investment_assets where id=$1",[id])==='2026-10-09','Saving news/display data cannot refresh the valuation date');
 await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${owner}',false);`);
 check(await scalar('select count(*)::int from investment_assets where chart_display is not null and news_monitor is not null')===1,'Owner can read their display and news fields');
 await db.exec(`select set_config('request.jwt.claim.sub','${other}',false);`);
 check(await scalar('select count(*)::int from investment_assets')===0,'Different owner cannot read the new data');
 await db.exec('reset role;');check(await scalar('select count(*)::int from investment_position_events')===0,'No fictional holding events are generated');
 console.log('V41 SQL: '+checks+' checks passed in PostgreSQL/PGlite. Existing news/Telegram schedules retained; no HTTP sent.');
}finally{await db.close();}
