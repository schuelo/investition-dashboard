import {memoryStore} from '../../server/memory-store.mjs';
import {createApi} from '../../server/api.mjs';
import {analyze} from './analysis.mjs';
export const DEMO_USER='11111111-1111-4111-8111-111111111111';
export function demoData(now=new Date()){
 const securities=[{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'K+S',symbol:'SDF.XETRA',currency:'EUR',isin:'DE000KSAG888',wkn:'KSAG88'},{id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',name:'Volkswagen Vorzüge',symbol:'VOW3.XETRA',currency:'EUR',isin:'DE0007664039',wkn:'766403'},{id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',name:'Schneider Electric',symbol:'SU.PA',currency:'EUR',isin:'FR0000121972',wkn:'860180'}].map(a=>({...a,user_id:DEMO_USER,kind:'Aktie',watched:true,news_enabled:true,manual_quote:{},news:{},widget:{},created_at:now.toISOString()}));
 const dates=[];let date=new Date(now);date.setUTCDate(date.getUTCDate()-1);for(let i=0;dates.length<260;i++){if(![0,6].includes(date.getUTCDay()))dates.unshift(date.toISOString().slice(0,10));date.setUTCDate(date.getUTCDate()-1);}
 const bars=securities.flatMap((a,n)=>dates.map((date,i)=>{const close=(n===0?12:n===1?89:190)*(1+i*.0009+Math.sin(i/12+n)*.018+Math.cos(i/4)*.004);return {user_id:DEMO_USER,security_id:a.id,date,open:close*.998,high:close*1.009,low:close*.991,close,volume:100000+i*500,source:'DEMO · synthetisch'};}));
 for(const a of securities){const b=bars.filter(b=>b.security_id===a.id).at(-1);a.quote={price:b.close,date:b.date,source:'DEMO · synthetisch'};}
 const positions=[{id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',security_id:securities[0].id,quantity:120,entry:13.9,opened_on:dates.at(-130)},{id:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',security_id:securities[1].id,quantity:25.5,entry:103.4,opened_on:dates.at(-100)}].map(p=>({...p,user_id:DEMO_USER}));
 const reports=securities.slice(0,2).map(a=>({id:crypto.randomUUID(),user_id:DEMO_USER,security_id:a.id,created_at:now.toISOString(),result:analyze({asset:{...a,quantity:1},bars:bars.filter(b=>b.security_id===a.id),now,options:{research:false}})}));
 const current=positions.reduce((sum,p)=>sum+p.quantity*securities.find(a=>a.id===p.security_id).quote.price,0);
 return {inv_securities:securities,inv_positions:positions,inv_bars:bars,inv_reports:reports,inv_snapshots:dates.slice(-50).map((date,i)=>({user_id:DEMO_USER,currency:'EUR',date,value:current-(49-i)*8+(Math.sin(i/5)-Math.sin(49/5))*50,cost:4304.7,missing:0}))};
}
export function createDemo({storage=globalThis.localStorage,seed}={}){
 let initial=seed;try{initial??=JSON.parse(storage.getItem('investition-neubau-demo'));}catch{}initial??=demoData();
 const db=memoryStore(initial,t=>{try{storage.setItem('investition-neubau-demo',JSON.stringify(t));}catch{}});
 const handler=createApi({authenticate:async()=>DEMO_USER,db,getEnv:()=>'',fetchImpl:async()=>new Response('<rss><channel></channel></rss>',{headers:{'Content-Type':'application/xml'}})});
 return {db,async invoke(body){const r=await handler(new Request('https://demo.invalid/api',{method:'POST',body:JSON.stringify(body)}));const value=await r.json();if(!r.ok)throw Error(value.error);return value;},reset(){storage.removeItem('investition-neubau-demo');}};
}
