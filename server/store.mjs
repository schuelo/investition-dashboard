import {AppError} from '../web/modules/domain.mjs';
export function createStore(client){
 const unwrap=r=>{if(r.error){const e=new AppError(r.error.code==='40001'?'Modellkonto wurde zwischenzeitlich geändert. Neu laden und erneut prüfen.':'Datenbankzugriff fehlgeschlagen. Einrichtung und Serverstatus prüfen.',r.error.code==='40001'?409:503);e.code=r.error.code;throw e;}return r.data;};
 return {
  async all(table,filter={},opts={}){let rows=[];for(let page=0;page<15;page++){let q=client.from(table).select('*');for(const [k,v]of Object.entries(filter))q=q.eq(k,v);if(opts.since)q=q.gte(opts.since.column,opts.since.value);const end=opts.limit?Math.min(page*1000+999,opts.limit-1):page*1000+999;q=q.order(opts.order||'id',{ascending:opts.ascending!==false}).range(page*1000,end);const data=unwrap(await q)||[];rows.push(...data);if(data.length<1000||opts.limit&&rows.length>=opts.limit)return rows;if(rows.length>=15000)throw new AppError('Datenumfang überschreitet diesen Abruf. Export/Import in kleinere Gruppen aufteilen.',413);}return rows;},
  async optional(table,filter={},opts={}){try{return await this.all(table,filter,opts);}catch(e){if(['42P01','PGRST205'].includes(e.code))return [];throw e;}},
  async one(table,filter){let q=client.from(table).select('*');for(const[k,v]of Object.entries(filter))q=q.eq(k,v);return unwrap(await q.maybeSingle());},
  async rpc(name,args){return unwrap(await client.rpc(name,args));},
  async update(table,filter,data){let q=client.from(table).update(data);for(const[k,v]of Object.entries(filter))q=q.eq(k,v);return unwrap(await q.select('*'));},
  async upsert(table,data,onConflict){return unwrap(await client.from(table).upsert(data,{onConflict}).select('*'));}
 };
}
