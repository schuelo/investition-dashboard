import {readFileSync,writeFileSync,readdirSync,mkdirSync,copyFileSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';import {join} from 'node:path';
export function build(root=fileURLToPath(new URL('../',import.meta.url))){
 const out=join(root,'dist');rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
 function copy(dir,target){mkdirSync(target,{recursive:true});for(const f of readdirSync(dir,{withFileTypes:true})){if(f.isDirectory())copy(join(dir,f.name),join(target,f.name));else{let data=readFileSync(join(dir,f.name));if(/\.m?js$/.test(f.name))data=Buffer.from(data.toString().replaceAll('../../server/','../server/'));writeFileSync(join(target,f.name),data);}}}
 copy(join(root,'web'),out);mkdirSync(join(out,'server'));
 for(const name of ['api.mjs','sources.mjs','providers.mjs','manual-sources.mjs','memory-store.mjs','legacy.mjs'])writeFileSync(join(out,'server',name),readFileSync(join(root,'server',name),'utf8').replaceAll('../web/modules/','../modules/'));
 if(process.env.SUPABASE_PROJECT_ID&&process.env.SUPABASE_PROJECT_ID!=='pzhfybtoyfttftgcrcxk'&&!process.env.SUPABASE_PUBLIC_KEY)throw Error('Für ein anderes Projekt SUPABASE_PUBLIC_KEY angeben.');
 if(process.env.SUPABASE_PUBLIC_KEY){const key=process.env.SUPABASE_PUBLIC_KEY,project=process.env.SUPABASE_PROJECT_ID;if(!/^[a-z0-9]{20}$/.test(project||''))throw Error('Projektkennung für öffentlichen Build fehlt.');const jwt=key.startsWith('eyJ')?JSON.parse(Buffer.from(key.split('.')[1]||'','base64url')):null;if(!key.startsWith('sb_publishable_')&&jwt?.role!=='anon')throw Error('Nur öffentlichen Publishable-/Anon-Key im Websitebuild verwenden.');writeFileSync(join(out,'config.js'),'window.INV_CONFIG=Object.freeze('+JSON.stringify({url:'https://'+project+'.supabase.co',key})+');\n');}
 copyFileSync(join(root,'release.json'),join(out,'release.json'));return out;
}
if(process.argv[1]===fileURLToPath(import.meta.url))console.log(build());
