import {createClient} from 'npm:@supabase/supabase-js@2.49.8';
import {createApi} from '../../../server/api.mjs';
import {createStore} from '../../../server/store.mjs';
import {pinnedHttpsPage} from '../../../server/pinned-https.mjs';
const env=(name:string)=>String(Deno.env.get(name)||'').trim();
const admin=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});
Deno.serve(createApi({db:createStore(admin),getEnv:env,getPage:pinnedHttpsPage,authenticate:async(request:Request)=>{
 const authorization=request.headers.get('Authorization')||'';if(!/^Bearer \S+$/.test(authorization))return null;
 const client=createClient(env('SUPABASE_URL'),env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
 const {data,error}=await client.auth.getUser();return error?null:data.user?.id;
}}));
