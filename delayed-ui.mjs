import {e,dateTime} from './investment-view.mjs';
import {delayedValuation} from './supabase/functions/_shared/delayed-quotes.mjs';
export function createDelayedUI({document,invoke,getSelected,getEpoch,getCapabilities,isRunning,setBusy,onAsset,loadAssets}){
 const $=id=>document.getElementById(id);let identity='',busy=false;
 function render(){const a=getSelected();$('rvDelayedPanel').hidden=!a?.id;if(!a?.id)return;
  if(identity!==a.id){identity=a.id;$('dqProvider').value=a.delayed_settings?.provider||'xetra';$('dqIsin').value=a.delayed_settings?.isin||a.config?.isin||a.chart_display?.isin||'';$('dqConfirmed').checked=a.delayed_settings?.confirmed===true;$('dqTerms').checked=a.delayed_settings?.terms_confirmed===true;$('dqEnabled').checked=a.delayed_settings?.enabled===true;}
  const probe=a.delayed_probe,active=delayedValuation(a),s=Date.parse(probe?.checked_at||'')>Date.parse(a.delayed_status?.attempted_at||'1970-01-01')?{...probe,attempted_at:probe.checked_at}:a.delayed_status;
  const q=active||null;
  const schedule=getCapabilities()?.delayed_scheduler;$('dqScheduler').textContent=schedule?.configured&&schedule?.active?'Separater Kurszeitplan eingerichtet · nur ausdrücklich aktivierte Werte.':'Noch kein aktiver Kurszeitplan nachgewiesen. Die V42-Action kann ihn mit dem vorhandenen Cron-Secret einrichten.';
  $('dqCurrent').innerHTML=q?.price_at?'<strong>'+e(q.price)+' '+e(q.currency)+'</strong> · '+e(q.mic)+' · Handel '+e(dateTime(q.price_at))+'<br><small>Mindestens 15 Minuten verzögert · '+e(q.status==='stale'?'Für Depotbewertung aktiv · Kurs veraltet / letzter Abruf ohne gültigen neuen Kurs':'Für Depotbewertung aktiv')+'</small>':'Noch kein aktiver offizieller Bewertungskurs.';
  if(probe?.status==='success'&&probe.quote?.price_at)$('dqCurrent').innerHTML+='<br><small>Separater Test: '+e(probe.quote.price)+' '+e(probe.quote.currency)+' · '+e(probe.quote.mic)+' · '+e(dateTime(probe.quote.price_at))+' · Aktivierung erst durch Speichern.</small>';
  if(!busy)$('dqStatus').textContent=s?.attempted_at?'Letzter Versuch '+dateTime(s.attempted_at)+' · '+s.status+(s.message?' · '+s.message:''):'';
 }
 async function save(test=false){const a=getSelected(),epoch=getEpoch();if(!a?.id||busy||isRunning())return;busy=true;setBusy(true);for(const id of ['dqTest','dqSave'])$(id).disabled=true;
  const settings={provider:$('dqProvider').value,isin:$('dqIsin').value,confirmed:$('dqConfirmed').checked,terms_confirmed:$('dqTerms').checked,enabled:test?false:$('dqEnabled').checked};
  $('dqStatus').textContent=test?'Offizielle Quelle testen … Kein Analyse- oder KI-Aufruf.':'Bewertungsquelle speichern …';
  try{if(test){const r=await invoke({action:'probe_delayed_quote',manual_start:true,asset_id:a.id,settings});if(epoch!==getEpoch()||getSelected()?.id!==a.id)return;onAsset(r.asset);$('dqStatus').textContent=r.probe?.status==='success'?'Test erfolgreich. Aktive Bewertungsquelle unverändert; gewünschte neue Quelle ausdrücklich aktivieren.':r.probe?.message||'Kein gültiger Testkurs. Aktive Bewertung bleibt erhalten.';}
   else{const r=await invoke({action:'save_delayed_settings',manual_start:true,asset_id:a.id,settings});if(epoch!==getEpoch()||getSelected()?.id!==a.id)return;onAsset(r.asset);await loadAssets({force:true,sync:false});if(epoch!==getEpoch()||getSelected()?.id!==a.id)return;$('dqStatus').textContent=settings.enabled?'Bewertungsquelle aktiviert. Der separate Zeitplan muss eingerichtet sein; Analysen bleiben manuell.':'Offizielle Depotbewertung ausgeschaltet.';}
  }catch(error){if(epoch===getEpoch()&&getSelected()?.id===a.id)$('dqStatus').textContent=error.message;}
  finally{if(epoch===getEpoch()){busy=false;setBusy(false);for(const id of ['dqTest','dqSave'])$(id).disabled=false;}}
 }
 $('dqTest').addEventListener('click',()=>save(true));$('dqForm').addEventListener('submit',event=>{event.preventDefault();return save(false);});
 return {render,reset(){identity='';busy=false;$('dqStatus').textContent='';for(const id of ['dqTest','dqSave'])$(id).disabled=false;}};
}
