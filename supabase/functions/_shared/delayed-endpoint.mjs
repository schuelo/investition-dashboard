import {validateDelayedSettings,fetchDelayedBatch,delayedValuation} from './delayed-quotes.mjs';
export async function refreshDelayedAssets(assets,{admin,fetchImpl,now=new Date()}={}){
 const results=[];
 for(const provider of ['xetra','frankfurt']){
  let batch=assets.filter(a=>a.delayed_settings?.provider===provider&&!a.archived_at);if(!batch.length)continue;
  batch=batch.filter(a=>{try{validateDelayedSettings(a,a.delayed_settings);return true;}catch{results.push({asset_id:a.id,status:'invalid',error:'Gespeicherte Bewertungszuordnung ist ungültig. Neu bestätigen.'});return false;}});if(!batch.length)continue;
  const pause=batch.flatMap(a=>[a.delayed_status?.retry_after,a.delayed_probe?.settings?.provider===provider?a.delayed_probe.retry_after:null]).filter(t=>Date.parse(t)>now.getTime()).sort().at(-1);if(pause){for(const a of batch)results.push({asset_id:a.id,status:'deferred',error:'Offizielle Anbieterpause bis '+pause});continue;}
  const quota=await admin.rpc('reserve_delayed_poll',{p_user_id:batch[0].user_id,p_provider:provider});
  if(quota.error||quota.data!==true){for(const a of batch)results.push({asset_id:a.id,status:'deferred',error:'Offizieller Abruf ist begrenzt: mindestens zehn Minuten Abstand und maximal 96 Prüfungen pro Quelle/Tag. Gespeicherter Kurs bleibt erhalten.'});continue;}
  let data=null,error=null,retry_after=null;try{data=await fetchDelayedBatch(provider,batch.map(a=>a.delayed_settings),{fetchImpl,now});}catch(e){error=e.message;retry_after=e.retry_after||null;}
  for(const a of batch){
   const quote=data?.quotes.find(q=>q.isin===a.delayed_settings.isin&&q.mic===a.delayed_settings.mic)||null;
   const status={status:quote?'success':error?'failed':'no_match',attempted_at:now.toISOString(),message:error||(!quote?'Kein passender Handel in den begrenzt geprüften Minutendateien. Letzte gültige Bewertung bleibt erhalten.':null),retry_after,files_scanned:data?.files_scanned||0,expanded_bytes:data?.expanded_bytes||0};
   const committed=await admin.rpc('commit_delayed_quote',{p_user_id:a.user_id,p_asset_id:a.id,p_settings:a.delayed_settings,p_quote:quote,p_status:status});
   results.push({asset_id:a.id,status:committed.data===true?status.status:'not_saved',error:committed.error?'Kursstatus nicht gespeichert. V42-SQL prüfen.':committed.data!==true?'Zuordnung oder neuerer Kursstand hat sich zwischenzeitlich geändert. Keine alte Antwort übernommen.':status.message,quote:committed.data===true?quote:null});
  }
 }
 return results;
}
export function testedDelayedSettings(asset,body,now=new Date()){
 const settings=validateDelayedSettings(asset,body);
 if(settings.enabled){const probe=asset.delayed_probe;
  const proof=probe?.status==='success'&&delayedValuation({...asset,delayed_settings:settings,delayed_quote:probe.quote},now);
  const existing=asset.delayed_status?.status==='success'&&delayedValuation({...asset,delayed_settings:settings},now);
  if(!proof&&!existing)throw Error('Vor der Automatik zuerst dieselbe Quelle/ISIN erfolgreich testen.');}
 return settings;
}
export async function probeDelayedAsset(asset,raw,{admin,fetchImpl,now=new Date()}={}){
 const settings=validateDelayedSettings(asset,{...raw,enabled:false});
 const pause=[asset.delayed_settings?.provider===settings.provider?asset.delayed_status?.retry_after:null,asset.delayed_probe?.settings?.provider===settings.provider?asset.delayed_probe.retry_after:null].filter(t=>Date.parse(t)>now.getTime()).sort().at(-1);
 let data=null,error=null,retry_after=pause||null;
 if(pause)error='Offizielle Anbieterpause bis '+pause;
 else{const quota=await admin.rpc('reserve_delayed_poll',{p_user_id:asset.user_id,p_provider:settings.provider});if(quota.error||quota.data!==true)error='Testabruf derzeit begrenzt. Zehn Minuten Abstand und Tagesbudget beachten.';
  else try{data=await fetchDelayedBatch(settings.provider,[settings],{fetchImpl,now});}catch(e){error=e.message;retry_after=e.retry_after||null;}}
 const quote=data?.quotes.find(q=>q.isin===settings.isin&&q.mic===settings.mic)||null;
 return {settings,status:quote?'success':'failed',checked_at:now.toISOString(),quote,message:error||(!quote?'Kein passender Handel in den geprüften Minutendateien. Aktive Bewertungsquelle bleibt unverändert.':null),retry_after};
}
