// Explicit optional live transport/schema check. Logs no trade records or signed URLs.
import {fetchDelayedBatch} from '../supabase/functions/_shared/delayed-quotes.mjs';
try{
 const r=await fetchDelayedBatch('xetra',[{provider:'xetra',isin:'DE000KSAG888',currency:'EUR',mic:'XETR'}],{sample:true,maxFiles:1});
 if(!r.records_scanned)throw Error('Keine auswertbaren Datensätze in der begrenzten Stichprobe. Live-Prüfung bleibt offen.');
 console.log(JSON.stringify({official_download:true,schema_valid:true,records_checked:r.records_scanned,matching_public_test_security:r.quotes.length,files:r.files_scanned,compressed_bytes:r.compressed_bytes,expanded_bytes:r.expanded_bytes,note:'Transport-/Schemaprüfung; keine vollständige Depotabdeckung oder Dauerlauf-Zusage.'}));
}catch(e){console.error('::error::Offizieller Live-Kursabruf nicht abgenommen: '+e.message);process.exitCode=1;}
