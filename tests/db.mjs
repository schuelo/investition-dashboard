import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';
export const alice='11111111-1111-4111-8111-111111111111',bob='22222222-2222-4222-8222-222222222222';
export async function database({legacy=false}={}){
 const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values('${alice}'),('${bob}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;`);
 if(legacy)await db.exec(`create table trade_plans(id uuid primary key,user_id uuid,name text,symbol text,market_symbol text,currency text,instrument_type text,direction text,status text,monitoring_enabled boolean,unique(id,user_id));create table depot_positions(id uuid primary key,user_id uuid,trade_id uuid,name text,symbol text,currency text,is_open boolean,quantity numeric,average_entry_price numeric,entry_date date,direction text,instrument_type text,foreign key(trade_id,user_id) references trade_plans(id,user_id));`);
 const setup=readFileSync(new URL('../supabase/setup.sql',import.meta.url),'utf8');await db.exec(setup);return db;
}
export function pgStore(db){
 const normalize=(v,k='')=>v instanceof Date?v.toISOString().slice(0,['date','opened_on'].includes(k)?10:undefined):Array.isArray(v)?v.map(x=>normalize(x)):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([key,x])=>[key,normalize(x,key)])):v;
 const id=x=>{if(!/^[a-z_]+$/.test(x))throw Error('Invalid identifier');return '"'+x+'"';},encode=x=>x!==null&&typeof x==='object'?JSON.stringify(x):x;
 const where=f=>Object.keys(f).length?' where '+Object.keys(f).map((k,i)=>id(k)+'=$'+(i+1)).join(' and '):'';
 return {
  async all(table,filter={},opts={}){return normalize((await db.query('select * from '+id(table)+where(filter)+(opts.order?' order by '+id(opts.order):''),Object.values(filter))).rows);},
  async optional(...args){try{return await this.all(...args);}catch(e){if(e.code==='42P01')return [];throw e;}},async one(t,f){return(await this.all(t,f))[0]||null;},
  async update(table,filter,data){const keys=Object.keys(data),fk=Object.keys(filter),q='update '+id(table)+' set '+keys.map((k,i)=>id(k)+'=$'+(i+1)).join(',')+' where '+fk.map((k,i)=>id(k)+'=$'+(keys.length+i+1)).join(' and ')+' returning *';return(await db.query(q,[...Object.values(data).map(encode),...Object.values(filter)])).rows;},
  async upsert(table,data,conflict){const keys=Object.keys(data),q='insert into '+id(table)+' ('+keys.map(id).join(',')+') values ('+keys.map((k,i)=>'$'+(i+1)).join(',')+') on conflict('+conflict.split(',').map(id).join(',')+') do update set '+keys.filter(k=>!conflict.split(',').includes(k)).map(k=>id(k)+'=excluded.'+id(k)).join(',')+' returning *';return(await db.query(q,Object.values(data).map(encode))).rows;},
  async rpc(name,p){const keys=Object.keys(p);return(await db.query('select '+id(name)+'('+keys.map((k,i)=>id(k)+'=> $'+(i+1)).join(',')+') as data',Object.values(p).map(encode))).rows[0].data;}
 };
}
export function postgresClient(db){
 const direct=pgStore(db),identifier=v=>{if(!/^[a-z_]+$/.test(v))throw Error('Invalid identifier');return '"'+v+'"';};
 const normalize=(v,k='')=>v instanceof Date?v.toISOString().slice(0,['date','opened_on'].includes(k)?10:undefined):Array.isArray(v)?v.map(x=>normalize(x)):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([key,x])=>[key,normalize(x,key)])):v;
 class Query{
  constructor(table){this.table=table;this.filters=[];this.orders=[];this.mode='read';this.single=false;this.start=0;this.end=999;}
  select(){return this;}eq(k,v){this.filters.push([k,'=',v]);return this;}gte(k,v){this.filters.push([k,'>=',v]);return this;}
  order(k,{ascending=true}={}){this.orders.push([k,ascending]);return this;}range(a,b){this.start=a;this.end=b;return this;}maybeSingle(){this.single=true;return this;}
  update(data){this.mode='update';this.data=data;return this;}upsert(data,opts){this.mode='upsert';this.data=data;this.opts=opts;return this;}
  async then(resolve,reject){try{let data;if(this.mode==='update')data=await direct.update(this.table,Object.fromEntries(this.filters.map(([k,op,v])=>[k,v])),this.data);else if(this.mode==='upsert')data=await direct.upsert(this.table,this.data,this.opts.onConflict);else{const params=this.filters.map(f=>f[2]),where=this.filters.length?' where '+this.filters.map(([k,op],i)=>identifier(k)+op+'$'+(i+1)).join(' and '):'',order=this.orders.length?' order by '+this.orders.map(([k,asc])=>identifier(k)+(asc?' asc':' desc')).join(','):'';data=normalize((await db.query('select * from '+identifier(this.table)+where+order+' limit '+(this.end-this.start+1)+' offset '+this.start,params)).rows);}resolve({data:this.single?data[0]||null:data,error:null});}catch(error){resolve({data:null,error:{message:error.message,code:error.code}});}}
 }
 return {from:table=>new Query(table),rpc:async(name,args)=>{try{return {data:await direct.rpc(name,args),error:null};}catch(e){return {data:null,error:{message:e.message,code:e.code}};}}};
}
