import {e,dateTime} from './investment-view.mjs';
export const newsNeedsReview=asset=>asset?.news_monitor?.requires_review===true&&asset.news_monitor.based_on_review_id===(asset.latest_review_id||null);
export function newsMonitorHtml(asset){
 const n=asset?.news_monitor;
 if(!n?.last_attempt_at)return '<h3>Nachrichten</h3><p class="compact-muted">Noch keine separate Newsprüfung gespeichert. Der bestehende Newsbot und Telegram laufen nach ihrem bisherigen Zeitplan.</p>';
 const a=n.assessment||{};
 return '<div class="quote-heading"><div><h3>Nachrichten</h3><strong>'+e(a.label||'Newsprüfung offen')+'</strong></div><span class="iv-badge '+(['risk','mixed','failed'].includes(a.status)?'warn':'')+'">Ohne KI</span></div>'+
  '<p class="compact-muted">Letzte Newsprüfung '+e(dateTime(n.last_attempt_at))+(n.status==='failed'?' · fehlgeschlagen':n.status==='partial'?' · mit Abrufhinweis':'')+'</p>'+
  (newsNeedsReview(asset)?'<p class="compact-status">Neue Meldungen seit dem letzten Bericht. Analyse bei Bedarf manuell aktualisieren.</p>':'')+
  '<details><summary>Meldungen und Prüfgrundlage · '+e(n.sources?.length||0)+'</summary><p>'+e(a.limitation||n.limitation)+'</p>'+
  (n.sources||[]).map(s=>'<p><a href="'+e(/^https:\/\//.test(s.canonical_url||'')?s.canonical_url:'#')+'" target="_blank" rel="noopener noreferrer">'+e(s.title)+'</a><br><small>'+e(s.source||'Quelle')+' · '+e(s.published_at?dateTime(s.published_at):'Datum unbekannt')+' · '+e(s.content_status==='metadata'?'Nur Metadaten':'Quellenauszug')+'</small></p>').join('')+
  (n.error?'<p>'+e(n.error)+'</p>':'')+(n.targeted_feed?.error?'<p>'+e(n.targeted_feed.error)+'</p>':'')+'</details>';
}
