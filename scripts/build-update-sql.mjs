// Generate repeatable additive updates while retaining the historical V40 bundles.
import {readFileSync,writeFileSync} from 'node:fs';
const root=new URL('../',import.meta.url),read=p=>readFileSync(new URL(p,root),'utf8'),version=JSON.parse(read('release.json')).version;
const base=['setup-v38-investment-review.sql','setup-v39-direct.sql','setup-v39-1-depotfix.sql','setup-v39-2-depot.sql','setup-v40-production.sql'];
const extended=['setup-v32-deep-analysis.sql','setup-v33-paperdepot.sql','setup-v35-wkn.sql','setup-v36-independent.sql'];
for(const [name,inputs,label]of [['setup-v40-depotupdate.sql',base,'40.0.0'],['setup-v40-gesamtupdate.sql',[...extended,...base],'40.0.0'],['setup-v41-depotupdate.sql',[...base,'setup-v41-manual-analysis.sql'],'41.0.0'],['setup-v41-gesamtupdate.sql',[...extended,...base,'setup-v41-manual-analysis.sql'],'41.0.0'],['setup-v42-depotupdate.sql',[...base,'setup-v41-manual-analysis.sql','setup-v42-delayed-quotes.sql'],version],['setup-v42-gesamtupdate.sql',[...extended,...base,'setup-v41-manual-analysis.sql','setup-v42-delayed-quotes.sql'],version]]){
 const sections=inputs.map(file=>{const sql=read(file);if(/cron\.(?:schedule|unschedule)|truncate|drop table/i.test(sql))throw Error('Unexpected destructive or scheduling operation in '+file);return '-- '+file+'\n'+sql.replace(/^begin;\s*$/gmi,'').replace(/^commit;\s*$/gmi,'').trim();});
 const result='-- V'+label+' additive update of an existing installation. Preserves data and schedules.\n-- '+name+'; not a bootstrap of an empty database.\nbegin;\n\n'+sections.join('\n\n')+'\n\ncommit;\n';
 if(process.argv.includes('--check')){if(read(name)!==result)throw Error('Combined migration is outdated: '+name);}else writeFileSync(new URL(name,root),result);
}
console.log('V40/V41/V42 migrations '+(process.argv.includes('--check')?'checked':'generated'));
