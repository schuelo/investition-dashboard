import test from 'node:test';
import assert from 'node:assert/strict';
import {apiHarness,alice,bob} from './fixtures/investment-api.mjs';
import {makeBars} from './fixtures/independent-market.mjs';
import {validateChartDisplay,savedChartDisplay,externalChartSymbol} from '../supabase/functions/_shared/chart-display.mjs';
import {newsMonitorSnapshot} from '../supabase/functions/_shared/news-monitor.mjs';
import {newsMonitorHtml,newsNeedsReview} from '../news-monitor-view.mjs';
import {assetRow} from '../direct-view.mjs';
import {createPriceUI} from '../price-ui.mjs';
import {productionSetup} from '../scripts/deploy-production.mjs';
import {mountExternalChart} from '../external-chart.mjs';
import {uiHarness} from './fixtures/investment-dom.mjs';

const now=new Date('2026-11-20T12:00:00Z');
const own=()=>({id:crypto.randomUUID(),user_id:alice,symbol:'SDF.XETRA',currency:'EUR',company:'K+S',config:{source:'eodhd',quote_confirmed:true,refresh_minutes:60},state:{price:12,price_date:'2026-11-19',decision:{code:'hold',label:'Halten prüfen',current:true}},enabled:true,next_check_at:'2026-11-01T00:00Z',analysis_at:'2026-11-19T12:00Z',checked_at:'2026-11-19T12:00Z'});
const article={id:'n1',symbols:['SDF.XETRA'],is_published:true,title:'K+S senkt Prognose',summary:'K+S senkt die Prognose für das laufende Geschäftsjahr nach einem erheblichen Rückgang im Auftragseingang.',published_at:'2026-11-20T09:00Z',url:'https://example.org/ks-result'};
const capabilities={features:['price_charts_v393','external_quotes_v41'],table_health:{display:true}};

function widgetDocument(){
 const els={};class El{
  constructor(tag){this.tagName=tag;this.children=[];this.style={};this.events={};this.dataset={};this.value='';this.checked=false;this.clientWidth=320;this.attributes={};this.textContent='';this._html='';}
  set innerHTML(v){this._html=v;this.children=[];}get innerHTML(){return this._html;}
  appendChild(el){this.children.push(el);return el;}addEventListener(n,f){(this.events[n]||=[]).push(f);}setAttribute(k,v){this.attributes[k]=v;}
  async fire(n){for(const f of this.events[n]||[])await f({target:this});}
 }
 return {els,createElement:tag=>new El(tag),getElementById:id=>els[id]||=new El('div')};
}

test('News-only cron cannot fetch quotes, reserve quote/AI quotas, recompute a report or change valuation dates for any configured source',async()=>{
 for(const source of ['eodhd','alphavantage','independent']){
  const a=own();a.config={...a.config,source,quote_symbol:source==='alphavantage'?'SDF.DEX':'SDF.DE'};
  a.latest_review_id=crypto.randomUUID();const old={id:a.latest_review_id,user_id:alice,asset_id:a.id,snapshot:{sources:[],created_at:a.analysis_at,price_date:a.state.price_date,decision:a.state.decision}};
  const before=structuredClone(a),h=apiHarness({tables:{investment_assets:[a],investment_reviews:[old],market_news:[article]},nowImpl:()=>now,env:{EODHD_API_TOKEN:'fixture',ALPHAVANTAGE_API_KEY:'fixture',GEMINI_API_KEY:'fixture',OPENAI_API_KEY:'fixture',DEEP_GEMINI_FREE_TIER_CONFIRMED:'true',DEEP_GEMINI_MODEL:'gemini-3.5-flash-lite'},fetchImpl:async url=>{assert.equal(new URL(url).hostname,'news.google.com');return new Response('<rss/>');}});
  const r=await h.post({action:'monitor'},{auth:false,secret:'private-cron-secret'});
  assert.equal(r.status,200);assert.equal(r.body.results[0].mode,'news_only');assert.equal(r.body.results[0].error,undefined);
  const actual=h.db.investment_assets[0];assert.deepEqual(actual.state,before.state);assert.equal(actual.analysis_at,before.analysis_at);assert.equal(actual.checked_at,before.checked_at);assert.equal(actual.latest_review_id,before.latest_review_id);
  assert.equal(actual.news_monitor.assessment.status,'risk');assert.equal(actual.news_monitor.requires_review,true);assert.equal(actual.news_monitor.last_attempt_at,now.toISOString());
  assert.deepEqual(h.db.investment_reviews,[old]);assert.equal(h.db.investment_market_cache,undefined);assert.equal(h.db.investment_portfolio_marks,undefined);
  assert.equal(h.rpcs.some(r=>/reserve|commit_investment_review|commit_investment_chat/.test(r.name)),false);assert.ok(h.requests.every(([url])=>new URL(url).hostname==='news.google.com'));
 }
});

test('A manual analysis still fetches the explicitly selected provider and produces its scenarios only on the manual action',async()=>{
 const a=own(),h=apiHarness({tables:{investment_assets:[a],market_news:[article]},nowImpl:()=>now,env:{EODHD_API_TOKEN:'fixture'},fetchImpl:async url=>{assert.equal(new URL(url).hostname,'eodhd.com');return new Response(JSON.stringify(makeBars(300,now)));}});
 const input={action:'analyze',asset_id:a.id,symbol:a.symbol,currency:a.currency,company:a.company,source:'eodhd',quote_confirmed:true};
 assert.equal((await h.post(input)).status,400);assert.equal(h.requests.length,0);
 const r=await h.post({...input,manual_start:true});assert.equal(r.status,200);assert.equal(r.body.review.saved,true);assert.equal(r.body.review.analysis.scenarios.length,6);assert.equal(h.requests.length,1);assert.equal(h.db.investment_reviews.length,1);
});

test('Chart confirmation is owner-bound, persistent and cannot become a price or analysis mutation',async()=>{
 const a=own(),h=apiHarness({tables:{investment_assets:[a]},nowImpl:()=>now});
 const r=await h.post({action:'save_chart_display',asset_id:a.id,manual_start:true,chart:{symbol:'XETR:SDF',confirmed:true}});
 assert.equal(r.status,200);assert.equal(savedChartDisplay(r.body.asset).symbol,'XETR:SDF');assert.deepEqual(r.body.asset.state,a.state);assert.equal(r.body.asset.analysis_at,a.analysis_at);assert.equal(h.requests.length,0);assert.equal(h.rpcs.some(r=>/reserve|commit/.test(r.name)),false);
 const other=apiHarness({owner:bob,tables:{investment_assets:[r.body.asset]}});assert.equal((await other.post({action:'save_chart_display',asset_id:a.id,manual_start:true,chart:{symbol:'XETR:SDF',confirmed:true}})).status,404);assert.equal(other.requests.length,0);
});

test('Unconfirmed, wrong-venue and script-bearing chart mappings are rejected before saving',async()=>{
 const a=own(),h=apiHarness({tables:{investment_assets:[a]}});
 for(const chart of [{symbol:'XETR:SDF',confirmed:false},{symbol:'NASDAQ:SDF',confirmed:true},{symbol:'XETR:<script>',confirmed:true},{symbol:'US:SDF',confirmed:true}])assert.equal((await h.post({action:'save_chart_display',asset_id:a.id,manual_start:true,chart})).status,422);
 assert.equal((await h.post({action:'save_chart_display',asset_id:a.id,chart:{symbol:'XETR:SDF',confirmed:true}})).status,400);assert.equal(h.db.investment_assets[0].chart_display,undefined);assert.equal(h.requests.length,0);
 assert.equal(externalChartSymbol({symbol:'MSFT.US'}),'');assert.equal(savedChartDisplay({...a,chart_display:{...validateChartDisplay(a,{symbol:'XETR:SDF',confirmed:true}),currency:'USD'}}),null);
});

test('A confirmed chart reopens automatically, uses one widget and clears on account reset without quote or model requests',async()=>{
 const a=own();a.chart_display=validateChartDisplay(a,{symbol:'XETR:SDF',confirmed:true});const d=widgetDocument(),calls=[];let owner=alice;
 const ui=createPriceUI({document:d,window:new EventTarget(),getOwner:()=>owner,getAsset:()=>a,getVisible:()=>true,getCapabilities:()=>capabilities,getInput:()=>({}),now:()=>now,invoke:async b=>{calls.push(b);assert.equal(b.action,'get_chart_series');return {series:[]};}});
 await ui.open();assert.equal(d.els.rvExternalHost.children.length,1);assert.equal(d.els.rvExternalDetails.open,false);const shell=d.els.rvExternalHost.children[0],script=shell.children[2];assert.match(script.src,/s3\.tradingview\.com/);assert.match(script.textContent,/XETR:SDF/);assert.doesNotMatch(script.textContent,/quantity|entry|user_id|api_key|token/);
 ui.render();ui.render();assert.equal(d.els.rvExternalHost.children[0],shell);const oldCallback=script.onload;owner=bob;ui.clear();oldCallback();assert.equal(d.els.rvExternalHost.children.length,0);assert.equal(d.els.rvPriceStatus.textContent,'');assert.equal(calls.length,1);
});

test('A manual chart selection persists once; reload reuses it without another backend save',async()=>{
 let a=own();const d=widgetDocument(),calls=[];
 const ui=createPriceUI({document:d,window:new EventTarget(),getOwner:()=>alice,getAsset:()=>a,getVisible:()=>true,getCapabilities:()=>capabilities,getInput:()=>({}),now:()=>now,onChanged:r=>{a=r.asset;},invoke:async b=>{calls.push(b);return b.action==='save_chart_display'?{asset:{...a,chart_display:validateChartDisplay(a,b.chart)}}:{series:[]};}});
 await ui.open();assert.equal(d.els.rvExternalHost.children.length,0);d.els.rvExternalConfirmed.checked=true;await d.els.rvExternalLoad.fire('click');assert.equal(d.els.rvExternalHost.children.length,1);assert.equal(a.chart_display.symbol,'XETR:SDF');await d.els.rvExternalLoad.fire('click');assert.equal(calls.filter(b=>b.action==='save_chart_display').length,1);
});

test('EOD-only widgets never offer unsupported minute intervals while US chart selection retains its explicit exchange',()=>{
 const d=widgetDocument(),host=d.getElementById('host');mountExternalChart({document:d,container:host,symbol:'XETR:SDF',confirmed:true});
 const config=JSON.parse(host.children[0].children[2].textContent);assert.ok(config.dateRanges.length>=4);assert.ok(config.dateRanges.every(range=>/\|(?:1D|1W|1M)$/.test(range)));assert.equal(config.dateRanges.some(range=>range.startsWith('1d|')),false);
 const a={symbol:'MSFT.US',currency:'USD'};assert.equal(validateChartDisplay(a,{symbol:'NASDAQ:MSFT',confirmed:true}).symbol,'NASDAQ:MSFT');assert.throws(()=>validateChartDisplay(a,{symbol:'GETTEX:MSFT',confirmed:true}),/US-Börse/);assert.throws(()=>validateChartDisplay({...own(),currency:'USD'},{symbol:'XETR:SDF',confirmed:true}),/EUR/);
});

test('A delayed chart-save response cannot replace another selected security',async()=>{
 let a=own(),release,entered,changes=0;const gate=new Promise(r=>release=r),ready=new Promise(r=>entered=r),d=widgetDocument();
 const ui=createPriceUI({document:d,window:new EventTarget(),getOwner:()=>alice,getAsset:()=>a,getVisible:()=>true,getCapabilities:()=>capabilities,getInput:()=>({}),now:()=>now,onChanged:()=>{changes++;},invoke:async b=>{if(b.action==='save_chart_display'){const old=a;entered();await gate;return {asset:{...old,chart_display:validateChartDisplay(old,b.chart)}};}return {series:[]};}});
 await ui.open();d.els.rvExternalConfirmed.checked=true;const pending=d.els.rvExternalLoad.fire('click');await ready;a={...own(),symbol:'VOW3.XETRA',id:crypto.randomUUID()};ui.render();release();await pending;assert.equal(changes,0);assert.equal(d.els.rvExternalHost.children.length,0);assert.equal(d.els.rvExternalSymbol.value,'XETR:VOW3');
});

test('A failed news read retains the last genuine sources and cannot re-date the saved analysis',()=>{
 const a=own();a.latest_review_id=crypto.randomUUID();const first=newsMonitorSnapshot(a,{rows:[article],now});a.news_monitor=first;
 const failed=newsMonitorSnapshot(a,{failed:true,error:'Quelle nicht erreichbar',now:new Date(now.getTime()+3600000)});
 assert.equal(failed.status,'failed');assert.equal(failed.assessment.status,'failed');assert.equal(failed.sources.length,1);assert.equal(failed.last_success_at,first.last_success_at);assert.equal(a.analysis_at,'2026-11-19T12:00Z');
});

test('New news is visible as a separate review prompt and cannot be represented as a fresh automatic trading recommendation',()=>{
 const a=own();a.latest_review_id=crypto.randomUUID();a.news_monitor=newsMonitorSnapshot(a,{rows:[article],previous:{sources:[]},now});
 assert.equal(newsNeedsReview(a),true);assert.match(assetRow(a,{index:0,now}),/News prüfen/);assert.match(newsMonitorHtml(a),/Neue Meldungen seit dem letzten Bericht/);assert.equal(a.state.decision.code,'hold');
 const later={...a,latest_review_id:crypto.randomUUID()};assert.equal(newsNeedsReview(later),false);
 const acknowledged=newsMonitorSnapshot(a,{rows:[article],previous:{sources:a.news_monitor.sources},now});assert.equal(acknowledged.requires_review,false);
});

test('Polling fresh news also updates an already open report without running a new analysis or leaving old thresholds active',async()=>{
 const a=own(),api=apiHarness({tables:{investment_assets:[a],market_news:[]},nowImpl:()=>now,fetchImpl:async()=>new Response('<rss/>')});
 const first=await api.post({action:'analyze',manual_start:true,asset_id:a.id,symbol:a.symbol,currency:a.currency,company:a.company,source:'csv',bars:makeBars(300,now)});
 const h=uiHarness({api});h.setNow(now);await h.controller.openAsset(api.db.investment_assets[0]);assert.match(h.els.rvResultBody.innerHTML,/class="direct-levels"/);
 api.db.market_news.push(article);await api.post({action:'monitor_once',manual_start:true});const calls=h.calls.length;await h.controller.loadAssets({force:true,sync:false});
 assert.match(h.els.rvResultBody.innerHTML,/Neue Nachrichten seit diesem Bericht/);assert.doesNotMatch(h.els.rvResultBody.innerHTML,/class="direct-levels"/);assert.match(h.els.rvNewsMonitor.innerHTML,/Neue Meldungen/);assert.equal(h.controller.getState().current.id,first.body.review.id);assert.equal(api.db.investment_reviews.length,1);assert.equal(h.calls.slice(calls).some(c=>c.body.action==='analyze'),false);
});

test('The manual-data source action opens the visible analysis tab rather than a hidden form',async()=>{
 const a=own(),api=apiHarness({tables:{investment_assets:[a]}}),h=uiHarness({api});await h.controller.openAsset(a);
 assert.equal(h.els.rvOverviewContent.hidden,false);await h.els.rvChoosePriceSource.fire('click');assert.equal(h.els.rvAnalysisContent.hidden,false);assert.equal(h.els.rvOverviewContent.hidden,true);assert.equal(h.els.rvQuoteSettings.open,true);assert.equal(h.els.rvTabAnalysis.getAttribute('aria-selected'),'true');assert.equal(api.requests.length,0);
});

test('News display escapes external content and never renders a javascript source URL',()=>{
 const html=newsMonitorHtml({...own(),news_monitor:{last_attempt_at:now.toISOString(),assessment:{label:'<img src=x onerror=alert(1)>'},sources:[{title:'<script>bad()</script>',canonical_url:'javascript:bad()'}]}});
 assert.doesNotMatch(html,/<script|<img|href="javascript:/);assert.match(html,/&lt;script&gt;/);
});

test('V41 deployment checks both display/news columns and stops when the migration has not reached the database',async()=>{
 let count=0;const responses=[[{ready:true}],[{ready:true}],[{ready:false}]];
 await assert.rejects(()=>productionSetup({mode:'check',target:'v41',projectId:'pzhfybtoyfttftgcrcxk',token:'fixture-token',fetchImpl:async()=>new Response(JSON.stringify(responses[count++]))}),/V41-SQL fehlt/);assert.equal(count,3);
});
