import test from 'node:test';import assert from 'node:assert/strict';import {gzipSync} from 'node:zlib';
import {validateChartDisplay} from '../supabase/functions/_shared/chart-display.mjs';
import {validateDelayedSettings,parseDelayedTrades,selectDelayedFiles,fetchDelayedBatch,delayedValuation} from '../supabase/functions/_shared/delayed-quotes.mjs';
import {refreshDelayedAssets,testedDelayedSettings,probeDelayedAsset} from '../supabase/functions/_shared/delayed-endpoint.mjs';
import {valuationQuote,portfolioValues} from '../supabase/functions/_shared/portfolio-value.mjs';
import {apiHarness,alice,bob} from './fixtures/investment-api.mjs';
import {postgresDepotApi} from './fixtures/depot-postgres.mjs';
import {uiHarness} from './fixtures/investment-dom.mjs';
import {delayedNeedsReview} from '../supabase/functions/_shared/delayed-quotes.mjs';
const now=new Date('2026-11-20T12:30:00Z'),isin='DE000KSAG888';
const asset=()=>({id:crypto.randomUUID(),user_id:alice,symbol:'SDF.XETRA',currency:'EUR',company:'K+S',config:{source:'stored',isin},state:{price:10,price_date:'2026-11-19',decision:{label:'Alter Bericht'}},analysis_at:'2026-11-19T12:00:00Z',checked_at:'2026-11-19T12:00:00Z'});
const settings=()=>({provider:'xetra',isin,currency:'EUR',mic:'XETR',enabled:false,confirmed:true,terms_confirmed:true});
const trade=patch=>({instrumentIdentificationCode:isin,price:12.44,priceCurrency:'EUR',venueOfExecution:'XETR',tradingDateAndTime:'2026-11-20T12:00:00Z',priceNotation:'MONE',...patch});
const quote=patch=>({provider:'xetra',isin,currency:'EUR',mic:'XETR',price:12.44,price_at:'2026-11-20T12:00:00.000Z',file:'DETR-posttrade-2026-11-20T12_01.json.gz',...patch});
const files=['DETR-posttrade-2026-11-20T12_01.json.gz','DETR-posttrade-2026-11-20T12_00.json.gz'];
const fakeFeed=(rows=[trade()])=>async url=>{const u=new URL(url);if(u.pathname==='/api/DETR-posttrade')return Response.json({CurrentFiles:files});if(u.pathname.startsWith('/api/download/'))return new Response(null,{status:301,headers:{location:'https://storage.googleapis.com/official-test-data/file.gz?temporary=opaque'}});assert.equal(u.hostname,'storage.googleapis.com');return new Response(gzipSync(rows.map(r=>JSON.stringify(r)).join('\n')));};
test('gettex display confirms the same ISIN while preserving the portfolio listing and existing Xetra mappings',()=>{
 const a=asset(),r=validateChartDisplay(a,{venue:'gettex',symbol:'GETTEX:SDF',isin,confirmed:true});assert.equal(r.asset_symbol,a.symbol);assert.equal(r.symbol,'GETTEX:SDF');assert.equal(r.isin,isin);assert.equal(a.symbol,'SDF.XETRA');assert.equal(validateChartDisplay(a,{symbol:'XETR:SDF',confirmed:true}).venue,undefined);
 for(const p of [{isin:'DE000KSAG889'},{isin:'DE0007164600'},{symbol:'NASDAQ:SDF'}])assert.throws(()=>validateChartDisplay(a,{venue:'gettex',symbol:'GETTEX:SDF',isin,confirmed:true,...p}));
});
test('Official settings require private-use confirmation, exact valid identity and EUR; no arbitrary provider or URL',()=>{
 const a=asset();assert.equal(validateDelayedSettings(a,settings()).mic,'XETR');
 for(const p of [{confirmed:false},{terms_confirmed:false},{isin:'DE000KSAG889'},{isin:'DE0007164600'},{provider:'https://evil.test'},{enabled:'true'}])assert.throws(()=>validateDelayedSettings(a,{...settings(),...p}));assert.throws(()=>validateDelayedSettings({...a,currency:'USD'},settings()));
});
test('Latest valid trade is selected by trade time, never file order or retrieval time',()=>{
 const rows=[trade(),trade({price:12.5,tradingDateAndTime:'2026-11-20T12:10:00Z'}),trade({price:11,tradingDateAndTime:'2026-11-20T11:00:00Z'})];const r=parseDelayedTrades(rows.map(r=>JSON.stringify(r)).join('\n'),[settings()],{now});assert.equal(r.quotes[0].price,12.5);assert.equal(r.quotes[0].price_at,'2026-11-20T12:10:00.000Z');
});
test('Wrong ISIN, currency, MIC, future records, invalid prices, percentages and correction records cannot update a valuation',()=>{
 const invalid=[{instrumentIdentificationCode:'DE0007164600'},{priceCurrency:'USD'},{venueOfExecution:'XFRA'},{tradingDateAndTime:'2026-11-21T12:00Z'},{tradingDateAndTime:'2026-11-20T12:00:00'},{price:-1},{price:'12,5'},{priceNotation:'PERC'}];
 for(const p of invalid)assert.equal(parseDelayedTrades(JSON.stringify(trade(p)),[settings()],{now}).quotes.length,0,JSON.stringify(p));
 assert.throws(()=>parseDelayedTrades('<html>error</html>',[settings()],{now}));
});
test('File selection rejects traversal, wrong markets, daily megafiles and duplicates',()=>{
 const list={CurrentFiles:[...files,files[0],'DETR-posttrade-daily-2026-11-20.json.gz','../private','DFRA-posttrade-2026-11-20T12_00.json.gz']};assert.deepEqual(selectDelayedFiles(list,'xetra'),files);assert.equal(selectDelayedFiles({CurrentFiles:[]},'xetra').length,0);assert.throws(()=>selectDelayedFiles({},'xetra'));
});
test('Bounded official listing/redirect/gzip path yields only the requested security and stops once found',async()=>{
 const requests=[],real=fakeFeed();const r=await fetchDelayedBatch('xetra',[settings()],{now,fetchImpl:async(...args)=>{requests.push(args);return real(...args);}});assert.equal(r.quotes[0].price,12.44);assert.equal(r.files_scanned,1);assert.equal(requests.length,3);assert.ok(requests.every(([u])=>['mfs.deutsche-boerse.com','storage.googleapis.com'].includes(new URL(u).hostname)));
});
test('Redirects cannot escape to other hosts, HTTP or credentials-bearing URLs',async()=>{
 for(const location of ['https://evil.test/file','http://storage.googleapis.com/file','https://user:secret@storage.googleapis.com/file']){
  let calls=0;await assert.rejects(()=>fetchDelayedBatch('xetra',[settings()],{now,fetchImpl:async()=>++calls===1?Response.json({CurrentFiles:files}):new Response(null,{status:302,headers:{location}})}),/Weiterleitung/);assert.equal(calls,2);
 }
});
test('429, expired links and oversized payloads stop without another provider or endless retries',async()=>{
 for(const status of [403,429,500]){let calls=0;await assert.rejects(()=>fetchDelayedBatch('xetra',[settings()],{fetchImpl:async()=>{calls++;return new Response('',{status});},now}),new RegExp('HTTP '+status));assert.equal(calls,1);}
 await assert.rejects(()=>fetchDelayedBatch('xetra',[settings()],{now,fetchImpl:async()=>new Response('x',{headers:{'content-length':'999999999'}})}),/Downloadbudget/);
});
test('A compressed expansion bomb is rejected within the configured processing budget',async()=>{
 let n=0;await assert.rejects(()=>fetchDelayedBatch('xetra',[settings()],{now,fetchImpl:async()=>++n===1?Response.json({CurrentFiles:files}):new Response(gzipSync(' '.repeat(8100000)))}),/Downloadbudget|Budget/);
});
test('Activation requires a successful matching test; a stale quote is never redated as current',()=>{
 const a={...asset(),delayed_settings:settings(),delayed_quote:quote(),delayed_status:{status:'success'}};assert.equal(testedDelayedSettings(a,{...settings(),enabled:true},now).enabled,true);assert.throws(()=>testedDelayedSettings({...a,delayed_status:{status:'failed'}},{...settings(),enabled:true},now));assert.throws(()=>testedDelayedSettings({...a,delayed_quote:quote({isin:'DE0007164600'})},{...settings(),enabled:true},now));
 const v=delayedValuation({...a,delayed_settings:{...settings(),enabled:true}},new Date('2026-11-22T12:00Z'));assert.equal(v.status,'stale');assert.equal(v.price_date,'2026-11-20');
});
test('Manual overrides retain priority and disabled/foreign official quotes never become portfolio values',()=>{
 const a={...asset(),delayed_settings:{...settings(),enabled:true},delayed_quote:quote()};assert.equal(valuationQuote(a,now).price,12.44);assert.equal(valuationQuote({...a,delayed_settings:settings()},now).price,10);assert.equal(valuationQuote({...a,valuation_override:{source:'manual',price:8,price_date:'2026-11-19'}},now).price,8);assert.equal(valuationQuote({...a,delayed_quote:quote({currency:'USD'})},now).price,10);
 const p=portfolioValues([{symbol:a.symbol,currency:'EUR',quantity:10,average_entry_price:10,instrument_type:'Aktie',direction:'Long'}],[a],now);assert.ok(Math.abs(p.groups[0].amount-124.4)<1e-10);assert.equal(a.state.price,10);assert.equal(a.analysis_at,'2026-11-19T12:00:00Z');
});
test('Official refresh performs no analysis/model/EODHD call and preserves the old quote after failure',async()=>{
 const a={...asset(),delayed_settings:settings(),delayed_quote:quote()},calls=[];const before=structuredClone(a);const admin={rpc:async(name,p)=>{calls.push({name,p});return {data:true};}};
 const r=await refreshDelayedAssets([a],{admin,now,fetchImpl:async()=>new Response('',{status:429})});assert.equal(r[0].status,'failed');assert.deepEqual(a,before);const c=calls.find(c=>c.name==='commit_delayed_quote');assert.equal(c.p.p_quote,null);assert.ok(calls.every(c=>['reserve_delayed_poll','commit_delayed_quote'].includes(c.name)));
});
test('Equal trade times with conflicting prices are rejected instead of selecting an arbitrary valuation',()=>{
 assert.throws(()=>parseDelayedTrades([trade(),trade({price:99})].map(r=>JSON.stringify(r)).join('\n'),[settings()],{now}),/Mehrdeutige/);
});
test('Retry-After is retained and prevents every new poll until the provider pause ends',async()=>{
 let status=null;const admin={rpc:async(name,p)=>{if(name==='commit_delayed_quote')status=p.p_status;return {data:true};}};
 const a={...asset(),delayed_settings:settings()};await refreshDelayedAssets([a],{admin,now,fetchImpl:async()=>new Response('',{status:429,headers:{'retry-after':'7200'}})});assert.equal(status.retry_after,'2026-11-20T14:30:00.000Z');a.delayed_status=status;
 const r=await refreshDelayedAssets([a],{admin:{rpc:async()=>assert.fail('No quota/network during provider pause')},now,fetchImpl:async()=>assert.fail('No network')});assert.equal(r[0].status,'deferred');
});
test('A newer valuation prompts a manual review while the saved analysis stays unchanged',()=>{
 const a={...asset(),delayed_settings:{...settings(),enabled:true},delayed_quote:quote()};assert.equal(delayedNeedsReview(a,now),true);assert.equal(delayedNeedsReview({...a,checked_at:'2026-11-20T12:20:00Z'},now),false);assert.equal(a.state.price,10);
});
test('The actual handler rejects foreign IDs and normal-user cron access before any official download',async()=>{
 const a={...asset(),user_id:bob},h=apiHarness({tables:{investment_assets:[a]}});assert.equal((await h.post({action:'refresh_delayed_quotes',manual_start:true,asset_ids:[a.id]})).status,404);assert.equal((await h.post({action:'monitor_quotes'})).status,401);assert.equal(h.requests.length,0);
});
test('Real PostgreSQL endpoint: test quote, explicit activation, changed depot valuation and unchanged analysis/holding',async()=>{
 const h=await postgresDepotApi({nowImpl:()=>now,fetchImpl:fakeFeed()});try{
  const a=asset();await h.db.query('insert into investment_assets(id,user_id,symbol,currency,company,config,state,analysis_at,checked_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9)',[a.id,alice,a.symbol,'EUR',a.company,JSON.stringify(a.config),JSON.stringify(a.state),a.analysis_at,a.checked_at]);
  const held=await h.db.query("insert into depot_positions(id,user_id,name,symbol,currency,quantity,average_entry_price,instrument_type,direction,is_open) values(gen_random_uuid(),$1,'K+S','SDF.XETRA','EUR',10,10,'Aktie','Long',true) returning id",[alice]);
  let r=await h.post({action:'save_delayed_settings',manual_start:true,asset_id:a.id,settings:{...settings(),enabled:true}});assert.equal(r.status,422);
  r=await h.post({action:'save_delayed_settings',manual_start:true,asset_id:a.id,settings:settings()});assert.equal(r.status,200);
  r=await h.post({action:'refresh_delayed_quotes',manual_start:true,asset_ids:[a.id]});assert.equal(r.status,200);assert.equal(r.body.results[0].status,'success');
  assert.equal(r.body.portfolio.groups[0].amount,100,'Test mode does not use the new quote for valuation');
  r=await h.post({action:'save_delayed_settings',manual_start:true,asset_id:a.id,settings:{...settings(),enabled:true}});assert.equal(r.status,200);
  r=await h.post({action:'portfolio_overview'});assert.ok(Math.abs(r.body.portfolio.groups[0].amount-124.4)<1e-10);
  const stored=(await h.db.query('select state,analysis_at from investment_assets where id=$1',[a.id])).rows[0];assert.equal(stored.state.price,10);assert.equal(new Date(stored.analysis_at).toISOString(),new Date(a.analysis_at).toISOString());assert.equal((await h.db.query('select quantity from depot_positions where id=$1',[held.rows[0].id])).rows[0].quantity*1,10);assert.equal((await h.db.query('select count(*)::int as n from investment_reviews')).rows[0].n,0);
 }finally{await h.close();}
});
test('Real controller opens official settings and reports a disabled test without starting a chart analysis',async()=>{
 const a=asset(),api=apiHarness({tables:{investment_assets:[a]}}),h=uiHarness({api});h.setNow(now);await h.controller.openAsset(a);assert.equal(h.els.rvDelayedPanel.hidden,false);assert.equal(h.els.dqIsin.value,isin);h.els.dqConfirmed.checked=true;h.els.dqTerms.checked=true;
 await h.els.dqTest.fire('click');assert.equal(h.calls.some(c=>c.body.action==='save_delayed_settings'),false);assert.equal(h.calls.some(c=>c.body.action==='probe_delayed_quote'),true);assert.equal(h.calls.some(c=>c.body.action==='analyze'),false);assert.match(h.els.dqStatus.textContent,/nicht erreichbar/);
});
test('A staged test never changes an active valuation, even for the same source or an invalid future quote',()=>{
 const a={...asset(),delayed_settings:{...settings(),enabled:true},delayed_quote:quote(),delayed_status:{status:'success'},delayed_probe:{status:'success',checked_at:now.toISOString(),quote:quote({price:99,price_at:'2026-11-20T12:10:00.000Z'})}};
 assert.equal(delayedValuation(a,now).price,12.44);assert.equal(delayedValuation({...a,delayed_probe:{...a.delayed_probe,quote:quote({price:999,price_at:'2999-01-01T00:00:00.000Z'})}},now).price,12.44);
 assert.equal(delayedValuation({...a,config:{...a.config,isin:'DE0007164600'}},now),null);
 assert.equal(delayedValuation({...a,delayed_status:{status:'failed'}},now).status,'stale');
});
test('Provider pauses apply to matching probes and automatic refresh; another source can still be tested',async()=>{
 const pause='2026-11-20T14:30:00.000Z',a={...asset(),delayed_settings:settings(),delayed_probe:{settings:settings(),retry_after:pause}};
 const blocked={rpc:async()=>assert.fail('No quota during provider pause')};const r=await refreshDelayedAssets([a],{admin:blocked,now});assert.equal(r[0].status,'deferred');
 const p=await probeDelayedAsset(a,settings(),{admin:blocked,now});assert.match(p.message,/Anbieterpause/);
 let called=0;await probeDelayedAsset(a,{...settings(),provider:'frankfurt'},{now,admin:{rpc:async()=>({data:true})},fetchImpl:async()=>{called++;return new Response('',{status:403});}});assert.equal(called,1);
});
test('Real PostgreSQL: testing an alternate source preserves the active quote and only explicit activation promotes its price',async()=>{
 const frank={...settings(),provider:'frankfurt',mic:'XFRA'},file='DFRA-posttrade-2026-11-20T12_10.json.gz';
 const h=await postgresDepotApi({nowImpl:()=>now,fetchImpl:async url=>new URL(url).pathname==='/api/DFRA-posttrade'?Response.json({CurrentFiles:[file]}):new Response(gzipSync(JSON.stringify(trade({price:13,venueOfExecution:'XFRA',tradingDateAndTime:'2026-11-20T12:10:00Z'}))))});
 try{const a={...asset(),delayed_settings:{...settings(),enabled:true},delayed_quote:quote(),delayed_status:{status:'success',attempted_at:'2026-11-20T12:20:00.000Z'}};
 await h.db.query('insert into investment_assets(id,user_id,symbol,currency,config,state,delayed_settings,delayed_quote,delayed_status) values($1,$2,$3,$4,$5,$6,$7,$8,$9)',[a.id,alice,a.symbol,a.currency,JSON.stringify(a.config),JSON.stringify(a.state),JSON.stringify(a.delayed_settings),JSON.stringify(a.delayed_quote),JSON.stringify(a.delayed_status)]);
 let r=await h.post({action:'probe_delayed_quote',manual_start:true,asset_id:a.id,settings:frank});assert.equal(r.status,200);assert.equal(r.body.probe.status,'success');assert.equal(r.body.probe.quote.price,13);assert.deepEqual(r.body.asset.delayed_settings,a.delayed_settings);assert.deepEqual(r.body.asset.delayed_quote,a.delayed_quote);assert.equal(valuationQuote(r.body.asset,now).price,12.44);
 r=await h.post({action:'save_delayed_settings',manual_start:true,asset_id:a.id,settings:{...frank,enabled:true}});assert.equal(r.status,200);assert.equal(valuationQuote(r.body.asset,now).price,13);assert.deepEqual(r.body.asset.state,a.state);assert.equal(r.body.asset.symbol,a.symbol);
 await h.db.query("update investment_delayed_polls set last_at=now()-interval '11 minutes' where user_id=$1",[alice]);
 r=await h.post({action:'probe_delayed_quote',manual_start:true,asset_id:a.id,settings:settings()});assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.probe.status,'failed');assert.equal(valuationQuote(r.body.asset,now).price,13);assert.equal(r.body.asset.delayed_settings.provider,'frankfurt');
 assert.equal((await h.db.query('select count(*)::int as n from investment_reviews')).rows[0].n,0);
 }finally{await h.close();}
});
test('The parser rejects unknown real-file schemas and correction/cancellation notices without inventing data',()=>{
 for(const flag of ['CANC','AMND','CORR'])assert.throws(()=>parseDelayedTrades(JSON.stringify(trade({modificationIndicator:flag})),[settings()],{now}),/Quellenkorrektur/);
 assert.throws(()=>parseDelayedTrades(JSON.stringify({ISIN:isin,price:12.44}),[settings()],{now}),/Datenschema/);
});
