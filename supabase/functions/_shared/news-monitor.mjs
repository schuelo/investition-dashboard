import {dedupeSources,relevantNews} from './deep-sources.mjs';
import {assessNews} from './review-news.mjs';

// Background path: excerpts and source metadata only. No candles, models or trading thresholds.
export function newsMonitorSnapshot(asset,{rows=[],feed=null,previous=null,now=new Date(),failed=false,error=null}={}){
 const input={symbol:asset.symbol,currency:asset.currency,company:asset.company||'',context:'',news_days:14};
 const sources=dedupeSources([...relevantNews(rows,input,now),...(feed?.sources||[]),...(failed?asset.news_monitor?.sources||[]:[])],now).slice(0,40);
 const assessment=assessNews(sources,input,now,{failed});
 const oldIds=new Set((previous?.sources||[]).map(s=>s.id));
 const additions=previous?sources.filter(s=>!oldIds.has(s.id)):[];
 const status=failed?'failed':feed&&feed.status!=='success'?'partial':'success';
 return {version:'41.0.0-news',mode:'news_only',status,last_attempt_at:now.toISOString(),
   last_success_at:failed?asset.news_monitor?.last_success_at||null:now.toISOString(),assessment,
   based_on_review_id:asset.latest_review_id||null,requires_review:additions.length>0,new_sources:additions.length,
   sources,targeted_feed:feed?{status:feed.status,fetched_at:feed.fetched_at||null,last_attempt_at:feed.last_attempt_at||feed.attempted_at||null,cached:feed.cached===true,error:feed.error||null}:null,
   error,limitation:'Automatische Newsprüfung ohne neue Kurse, Chartanalyse, Simulation oder KI. Der letzte manuelle Bericht behält seinen eigenen Datenstand.'};
}
