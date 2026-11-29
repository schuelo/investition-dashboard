-- Investition Neubau 1.0.0. One idempotent setup; legacy data and jobs remain intact.
begin;
-- Minimal optional bridge columns for an existing newsbot; no legacy row is deleted.
do $$begin
 if to_regclass('public.depot_positions') is not null then
  alter table public.depot_positions add column if not exists quantity numeric,add column if not exists average_entry_price numeric,add column if not exists entry_date date,add column if not exists direction text,add column if not exists instrument_type text;
 end if;
 if to_regclass('public.trade_plans') is not null then
  alter table public.trade_plans add column if not exists market_symbol text,add column if not exists quantity numeric default 0,add column if not exists monitoring_enabled boolean default false;
 end if;
end $$;
create table if not exists public.inv_securities(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 symbol text not null,currency text not null,name text not null,isin text not null default '',wkn text not null default '',kind text not null default 'Aktie',
 watched boolean not null default true,news_enabled boolean not null default true,archived_at timestamptz,
 quote jsonb not null default '{}',manual_quote jsonb not null default '{}',attempt jsonb not null default '{}',news jsonb not null default '{}',widget jsonb not null default '{}',
 legacy jsonb not null default '{}',position_changed_at timestamptz,created_at timestamptz not null default now(),unique(user_id,symbol,currency),unique(id,user_id));
alter table public.inv_securities add column if not exists position_changed_at timestamptz;
create table if not exists public.inv_positions(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id),security_id uuid not null,
 quantity numeric,entry numeric,opened_on date,closed_at timestamptz,needs_review boolean not null default false,
 legacy_position_id uuid,legacy_plan_id uuid,created_at timestamptz not null default now(),
 foreign key(security_id,user_id) references inv_securities(id,user_id),check(quantity is null or quantity>=0),check(entry is null or entry>0));
create table if not exists public.inv_reports(
 id uuid primary key default gen_random_uuid(),user_id uuid not null,security_id uuid not null,result jsonb not null,
 created_at timestamptz not null default now(),legacy boolean not null default false,foreign key(security_id,user_id) references inv_securities(id,user_id),unique(id,security_id,user_id));
create table if not exists public.inv_messages(
 id uuid primary key default gen_random_uuid(),user_id uuid not null,security_id uuid not null,report_id uuid,role text not null,content text not null,
 created_at timestamptz not null default now(),meta jsonb not null default '{}',foreign key(security_id,user_id) references inv_securities(id,user_id),
 foreign key(report_id,security_id,user_id) references inv_reports(id,security_id,user_id),check(role in ('user','assistant','note','external')),check(length(content) between 1 and 12000));
create table if not exists public.inv_bars(user_id uuid not null,security_id uuid not null,date date not null,open numeric not null,high numeric not null,low numeric not null,close numeric not null,volume numeric not null default 0,
 source text not null,primary key(user_id,security_id,date),foreign key(security_id,user_id) references inv_securities(id,user_id),check(low>0 and high>=greatest(open,close) and low<=least(open,close)),check(volume>=0));
create table if not exists public.inv_events(id uuid primary key default gen_random_uuid(),user_id uuid not null,security_id uuid,kind text not null,data jsonb not null,created_at timestamptz not null default now());
create table if not exists public.inv_snapshots(user_id uuid not null,currency text not null,date date not null,value numeric,cost numeric,missing integer not null default 0,primary key(user_id,currency,date));
create table if not exists public.inv_jobs(id uuid primary key,user_id uuid not null,security_id uuid not null,kind text not null,status text not null,phase text not null default '',result_id uuid,error text,started_at timestamptz not null default now(),finished_at timestamptz,foreign key(security_id,user_id) references inv_securities(id,user_id));
create table if not exists public.inv_cache(user_id uuid not null,key text not null,value jsonb not null,expires_at timestamptz not null,primary key(user_id,key));
create table if not exists public.inv_requests(user_id uuid not null,id uuid not null,action text not null,input jsonb not null,result jsonb,created_at timestamptz not null default now(),primary key(user_id,id));
create table if not exists public.inv_limits(user_id uuid not null,kind text not null,day date not null,calls integer not null,last_at timestamptz not null,primary key(user_id,kind,day));
create table if not exists public.inv_legacy_map(user_id uuid not null,source text not null,old_id text not null,new_id uuid not null,primary key(user_id,source,old_id));
create table if not exists public.inv_paper(user_id uuid primary key references auth.users(id),state jsonb not null,version bigint not null default 0,updated_at timestamptz not null default now());
alter table public.inv_paper add column if not exists version bigint not null default 0;
do $$declare t text;begin
 foreach t in array array['inv_securities','inv_positions','inv_reports','inv_messages','inv_bars','inv_events','inv_snapshots','inv_jobs','inv_cache','inv_requests','inv_limits','inv_legacy_map','inv_paper'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 if not exists(select 1 from pg_policies where schemaname='public' and tablename=t and policyname='own_read') then execute format('create policy own_read on public.%I for select to authenticated using (user_id=auth.uid())',t);end if;
 end loop;
end $$;
create index if not exists inv_report_order on inv_reports(user_id,security_id,created_at desc);
create index if not exists inv_message_order on inv_messages(user_id,security_id,created_at);
create index if not exists inv_position_owner on inv_positions(user_id,security_id);

create or replace function public.inv_budget(p_user_id uuid,p_kind text,p_max integer,p_seconds integer) returns boolean language plpgsql security definer set search_path=public as $$
declare ok boolean;begin
 if p_max<1 or p_max>200 or p_seconds<1 then return false;end if;
 delete from inv_limits where user_id=p_user_id and day<current_date-14;
 insert into inv_limits values(p_user_id,p_kind,current_date,1,now()) on conflict(user_id,kind,day) do update set calls=inv_limits.calls+1,last_at=now() where inv_limits.calls<p_max and inv_limits.last_at<now()-make_interval(secs=>p_seconds) returning true into ok;
 return coalesce(ok,false);end $$;

-- The adapter only writes a compatibility mirror for the unchanged deployed newsbot.
-- Any incompatible legacy schema aborts the entire new holding transaction.
create or replace function public.inv_mirror(p inv_positions) returns void language plpgsql security definer set search_path=public as $$
declare a inv_securities;plan_id uuid;position_id uuid;status_text text;begin
 if to_regclass('public.depot_positions') is null or to_regclass('public.trade_plans') is null then return;end if;
 select * into a from inv_securities where id=p.security_id and user_id=p.user_id;
 plan_id:=coalesce(p.legacy_plan_id,nullif(a.legacy->>'mirror_plan_id','')::uuid,gen_random_uuid());position_id:=coalesce(p.legacy_position_id,p.id);
 status_text:=case when p.closed_at is null or exists(select 1 from inv_positions where user_id=p.user_id and legacy_plan_id=plan_id and closed_at is null and id<>p.id) then 'Position offen' when a.watched then 'Beobachten' else 'Geschlossen' end;
 execute 'insert into trade_plans(id,user_id,name,symbol,market_symbol,currency,instrument_type,direction,status,monitoring_enabled,quantity) values($1,$2,$3,$4,$5,$6,$7,''Long'',$8,false,0) on conflict(id) do update set name=excluded.name,symbol=excluded.symbol,market_symbol=excluded.market_symbol,status=excluded.status where trade_plans.user_id=excluded.user_id'
 using plan_id,p.user_id,a.name,a.symbol,a.symbol,a.currency,a.kind,status_text;
 execute 'insert into depot_positions(id,user_id,trade_id,name,symbol,currency,is_open,quantity,average_entry_price,entry_date,direction,instrument_type) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,''Long'',$11) on conflict(id) do update set trade_id=excluded.trade_id,name=excluded.name,symbol=excluded.symbol,currency=excluded.currency,direction=excluded.direction,instrument_type=excluded.instrument_type,is_open=excluded.is_open,quantity=excluded.quantity,average_entry_price=excluded.average_entry_price,entry_date=excluded.entry_date where depot_positions.user_id=excluded.user_id'
 using position_id,p.user_id,plan_id,a.name,a.symbol,a.currency,p.closed_at is null,p.quantity,p.entry,p.opened_on,a.kind;
 update inv_positions set legacy_plan_id=plan_id,legacy_position_id=position_id where id=p.id and user_id=p.user_id;
end $$;

create or replace function public.inv_sync_plans(p_user_id uuid,p_security_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare a inv_securities;k uuid;status_text text;held boolean;watched_any boolean;begin
 if to_regclass('public.trade_plans') is null then return;end if;
 select * into a from inv_securities where id=p_security_id and user_id=p_user_id;
 if not found then return;end if;
 if a.watched and a.archived_at is null and not exists(select 1 from inv_positions where user_id=p_user_id and security_id=a.id and legacy_plan_id is not null) and nullif(a.legacy->>'mirror_plan_id','') is null and (jsonb_typeof(a.legacy->'legacy_trade_ids') is distinct from 'array' or a.legacy->'legacy_trade_ids'='[]'::jsonb) and a.legacy->>'source' is distinct from 'trade_plans' then
  k:=gen_random_uuid();execute 'insert into trade_plans(id,user_id,name,symbol,market_symbol,currency,instrument_type,direction,status,monitoring_enabled,quantity) values($1,$2,$3,$4,$4,$5,$6,''Long'',''Beobachten'',false,0)' using k,p_user_id,a.name,a.symbol,a.currency,a.kind;
  update inv_securities set legacy=legacy||jsonb_build_object('mirror_plan_id',k) where id=a.id;select * into a from inv_securities where id=a.id;
 end if;
 for k in select legacy_plan_id from inv_positions where user_id=p_user_id and security_id=a.id and legacy_plan_id is not null
 union select (value#>>'{}')::uuid from jsonb_array_elements(case when jsonb_typeof(a.legacy->'legacy_trade_ids')='array' then a.legacy->'legacy_trade_ids' else '[]'::jsonb end)
 union select nullif(a.legacy->>'mirror_plan_id','')::uuid
 union select old_id::uuid from inv_legacy_map where user_id=p_user_id and source='trade_plans' and new_id=a.id
 union select case when a.legacy->>'source'='trade_plans' then nullif(a.legacy->>'id','')::uuid else null end loop
  if k is null then continue;end if;
  select exists(select 1 from inv_positions where user_id=p_user_id and legacy_plan_id=k and closed_at is null) into held;
  select exists(select 1 from inv_positions p join inv_securities s on s.id=p.security_id and s.user_id=p.user_id where p.user_id=p_user_id and p.legacy_plan_id=k and s.watched and s.archived_at is null) into watched_any;
  status_text:=case when held then 'Position offen' when watched_any or a.watched and a.archived_at is null then 'Beobachten' else 'Geschlossen' end;
  execute 'update trade_plans set status=$1,monitoring_enabled=false where id=$2 and user_id=$3' using status_text,k,p_user_id;
 end loop;
end $$;
revoke all on function inv_sync_plans(uuid,uuid) from public,anon,authenticated;
create or replace function public.inv_mutate(p_user_id uuid,p_action text,p_data jsonb,p_request_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare old_request inv_requests;a inv_securities;p inv_positions;old_p jsonb;out jsonb;key_id uuid;bar jsonb;fingerprint jsonb;
begin
 fingerprint:=jsonb_build_object('sha256',encode(sha256(convert_to(p_data::text,'UTF8')),'hex'));
 insert into inv_requests(user_id,id,action,input) values(p_user_id,p_request_id,p_action,fingerprint) on conflict do nothing;
 select * into old_request from inv_requests where user_id=p_user_id and id=p_request_id for update;
 if old_request.action<>p_action or old_request.input<>fingerprint then raise exception 'Request identity reused with different data';end if;
 if old_request.result is not null then return old_request.result;end if;
 if p_action='security' then
  insert into inv_securities(user_id,symbol,currency,name,isin,wkn,kind) values(p_user_id,p_data->>'symbol',p_data->>'currency',p_data->>'name',coalesce(p_data->>'isin',''),coalesce(p_data->>'wkn',''),coalesce(p_data->>'kind','Aktie'))
  on conflict(user_id,symbol,currency) do update set name=excluded.name,isin=case when inv_securities.isin='' then excluded.isin else inv_securities.isin end,watched=true,archived_at=null returning * into a;
  if p_data->>'isin'<>'' and a.isin<>p_data->>'isin' then raise exception 'Security identity conflict';end if;
  perform inv_sync_plans(p_user_id,a.id);select * into a from inv_securities where id=a.id;out:=to_jsonb(a);
 elsif p_action='paper' then
  insert into inv_paper(user_id,state,version,updated_at) values(p_user_id,p_data->'state',1,now()) on conflict(user_id) do update set state=excluded.state,version=inv_paper.version+1,updated_at=now() where inv_paper.version=(p_data->>'expected_version')::bigint returning state into out;
  if not found then raise exception using message='Paper account changed; reload before retry',errcode='40001';end if;
 else
  select * into a from inv_securities where id=(p_data->>'security_id')::uuid and user_id=p_user_id for update;
  if not found then raise exception 'Own security not found';end if;
  if a.archived_at is not null and p_action not in ('restore') then raise exception 'Security archived';end if;
  case p_action
  when 'position' then
   if nullif(p_data->>'id','') is not null then select * into p from inv_positions where id=(p_data->>'id')::uuid and user_id=p_user_id and security_id=a.id for update;if not found then raise exception 'Own holding not found';end if;old_p:=to_jsonb(p);end if;
   if coalesce((p_data->>'close')::boolean,false) then
    update inv_positions set closed_at=now() where id=p.id and user_id=p_user_id returning * into p;
   else
    if not ((p_data->>'quantity')::numeric>0 and (p_data->>'entry')::numeric>0) then raise exception 'Positive quantity and entry required';end if;
    insert into inv_positions(id,user_id,security_id,quantity,entry,opened_on) values(coalesce(p.id,gen_random_uuid()),p_user_id,a.id,(p_data->>'quantity')::numeric,(p_data->>'entry')::numeric,nullif(p_data->>'opened_on','')::date)
    on conflict(id) do update set quantity=excluded.quantity,entry=excluded.entry,opened_on=excluded.opened_on,closed_at=null,needs_review=false where inv_positions.user_id=p_user_id returning * into p;
   end if;
   perform inv_mirror(p);perform inv_sync_plans(p_user_id,a.id);update inv_securities set position_changed_at=now() where id=a.id;out:=to_jsonb(p);
   insert into inv_events(user_id,security_id,kind,data) values(p_user_id,a.id,'Bestand',jsonb_build_object('before',old_p,'after',out));
  when 'watch' then
   update inv_securities set watched=(p_data->>'watched')::boolean where id=a.id returning * into a;perform inv_sync_plans(p_user_id,a.id);out:=to_jsonb(a);
  when 'news_toggle' then
   update inv_securities set news_enabled=(p_data->>'enabled')::boolean where id=a.id returning * into a;out:=to_jsonb(a);
  when 'archive' then
   if p_data->'confirmed'<>'true'::jsonb then raise exception 'Confirmation required';end if;
   update inv_securities set archived_at=now(),watched=false,news_enabled=false where id=a.id;
   for p in update inv_positions set closed_at=now() where security_id=a.id and user_id=p_user_id and closed_at is null returning * loop perform inv_mirror(p);end loop;
   perform inv_sync_plans(p_user_id,a.id);
   insert into inv_events(user_id,security_id,kind,data) values(p_user_id,a.id,'Archiviert',p_data);out:=jsonb_build_object('id',a.id);
  when 'restore' then update inv_securities set archived_at=null,watched=true where id=a.id returning * into a;perform inv_sync_plans(p_user_id,a.id);out:=to_jsonb(a);
  when 'widget' then update inv_securities set widget=p_data->'widget' where id=a.id returning * into a;out:=to_jsonb(a);
  when 'manual_quote' then update inv_securities set manual_quote=p_data->'quote' where id=a.id returning * into a;out:=to_jsonb(a);
  when 'quote' then
   if coalesce(a.quote->>'date','')<=p_data->'quote'->>'date' then update inv_securities set quote=p_data->'quote',attempt=p_data->'attempt' where id=a.id returning * into a;end if;out:=to_jsonb(a);
  when 'attempt' then update inv_securities set attempt=p_data->'attempt' where id=a.id returning * into a;out:=to_jsonb(a);
  when 'bars' then
   for bar in select value from jsonb_array_elements(p_data->'bars') loop
    insert into inv_bars values(p_user_id,a.id,(bar->>'date')::date,(bar->>'open')::numeric,(bar->>'high')::numeric,(bar->>'low')::numeric,(bar->>'close')::numeric,(bar->>'volume')::numeric,p_data->>'source')
    on conflict(user_id,security_id,date) do update set open=excluded.open,high=excluded.high,low=excluded.low,close=excluded.close,volume=excluded.volume,source=excluded.source;
   end loop;
   select value into bar from jsonb_array_elements(p_data->'bars') order by value->>'date' desc limit 1;
   if coalesce(a.quote->>'date','')<=bar->>'date' then update inv_securities set quote=jsonb_build_object('price',bar->'close','date',bar->>'date','source',p_data->>'source'),attempt=jsonb_build_object('status','success','at',now()) where id=a.id returning * into a;end if;out:=to_jsonb(a);
  when 'note' then
   if length(coalesce(p_data->>'content','')) not between 1 and 12000 then raise exception 'Message length invalid';end if;
   insert into inv_messages(user_id,security_id,report_id,role,content,meta) values(p_user_id,a.id,nullif(p_data->>'report_id','')::uuid,'note',p_data->>'content',coalesce(p_data->'meta','{}')) returning to_jsonb(inv_messages.*) into out;
  else raise exception 'Unknown command';end case;
 end if;
 update inv_requests set result=out where user_id=p_user_id and id=p_request_id;return out;
end $$;

create or replace function public.inv_claim_job(p_user_id uuid,p_security_id uuid,p_id uuid,p_kind text) returns jsonb language plpgsql security definer set search_path=public as $$
declare j inv_jobs;begin
 perform 1 from inv_securities where id=p_security_id and user_id=p_user_id and archived_at is null for update;if not found then raise exception 'Own active security required';end if;
 select * into j from inv_jobs where id=p_id;
 if found then if j.user_id<>p_user_id or j.security_id<>p_security_id or j.kind<>p_kind then raise exception 'Foreign job';end if;return to_jsonb(j)||jsonb_build_object('claimed',false);end if;
 if exists(select 1 from inv_jobs where user_id=p_user_id and security_id=p_security_id and status='running' and started_at>now()-interval '2 minutes') then raise exception 'Operation already running';end if;
 update inv_jobs set status='failed',error='Vorherige Bearbeitung abgelaufen',finished_at=now() where user_id=p_user_id and security_id=p_security_id and status='running';
 insert into inv_jobs(id,user_id,security_id,kind,status,phase) values(p_id,p_user_id,p_security_id,p_kind,'running','Daten prüfen') returning * into j;return to_jsonb(j)||jsonb_build_object('claimed',true);
end $$;
create or replace function public.inv_finish_job(p_user_id uuid,p_id uuid,p_result jsonb,p_error text default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare j inv_jobs;r inv_reports;begin
 select * into j from inv_jobs where id=p_id and user_id=p_user_id for update;if not found then raise exception 'Own job missing';end if;
 if j.status<>'running' then return to_jsonb(j);end if;
 if p_error is null then
  if j.kind='analysis' then insert into inv_reports(user_id,security_id,result) values(p_user_id,j.security_id,p_result) returning * into r;
  else
   insert into inv_messages(user_id,security_id,report_id,role,content,meta) values(p_user_id,j.security_id,nullif(p_result->>'report_id','')::uuid,'user',p_result->>'question','{}'),(p_user_id,j.security_id,nullif(p_result->>'report_id','')::uuid,'assistant',p_result->>'answer',jsonb_build_object('provider',p_result->>'provider','model',p_result->>'model'));
  end if;
 end if;
 update inv_jobs set status=case when p_error is null then 'success' else 'failed' end,phase=case when p_error is null then 'Gespeichert' else 'Fehlgeschlagen' end,error=p_error,result_id=r.id,finished_at=now() where id=p_id returning * into j;return to_jsonb(j);
end $$;
revoke all on function inv_budget(uuid,text,integer,integer),inv_mirror(inv_positions),inv_mutate(uuid,text,jsonb,uuid),inv_claim_job(uuid,uuid,uuid,text),inv_finish_job(uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function inv_budget(uuid,text,integer,integer),inv_mutate(uuid,text,jsonb,uuid),inv_claim_job(uuid,uuid,uuid,text),inv_finish_job(uuid,uuid,jsonb,text) to service_role;
create or replace function public.inv_import(p_user_id uuid,p_bundle jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare r jsonb;sc integer:=0;pc integer:=0;rc integer:=0;mc integer:=0;n integer;begin
 for r in select value from jsonb_array_elements(p_bundle->'securities') loop
  insert into inv_securities(id,user_id,symbol,currency,name,isin,wkn,kind,watched,news_enabled,quote,manual_quote,news,widget,archived_at,legacy)
  values((r->>'id')::uuid,p_user_id,r->>'symbol',r->>'currency',r->>'name',coalesce(r->>'isin',''),coalesce(r->>'wkn',''),coalesce(r->>'kind','Aktie'),(r->>'watched')::boolean,(r->>'news_enabled')::boolean,coalesce(r->'quote','{}'),coalesce(r->'manual_quote','{}'),coalesce(r->'news','{}'),coalesce(r->'widget','{}'),nullif(r->>'archived_at','')::timestamptz,coalesce(r->'legacy','{}')) on conflict do nothing;get diagnostics n=row_count;sc:=sc+n;
 end loop;
 for r in select value from jsonb_array_elements(p_bundle->'positions') loop
  insert into inv_positions(id,user_id,security_id,quantity,entry,opened_on,closed_at,needs_review,legacy_position_id,legacy_plan_id) values((r->>'id')::uuid,p_user_id,(r->>'security_id')::uuid,(r->>'quantity')::numeric,(r->>'entry')::numeric,nullif(r->>'opened_on','')::date,nullif(r->>'closed_at','')::timestamptz,(r->>'needs_review')::boolean,nullif(r->>'legacy_position_id','')::uuid,nullif(r->>'legacy_plan_id','')::uuid) on conflict do nothing;get diagnostics n=row_count;pc:=pc+n;
 end loop;
 for r in select value from jsonb_array_elements(p_bundle->'reports') loop
  insert into inv_reports(id,user_id,security_id,result,created_at,legacy) values((r->>'id')::uuid,p_user_id,(r->>'security_id')::uuid,r->'result',(r->>'created_at')::timestamptz,true) on conflict do nothing;get diagnostics n=row_count;rc:=rc+n;
 end loop;
 for r in select value from jsonb_array_elements(p_bundle->'messages') loop
  insert into inv_messages(id,user_id,security_id,report_id,role,content,created_at,meta) values((r->>'id')::uuid,p_user_id,(r->>'security_id')::uuid,nullif(r->>'report_id','')::uuid,r->>'role',r->>'content',(r->>'created_at')::timestamptz,r->'meta') on conflict do nothing;get diagnostics n=row_count;mc:=mc+n;
 end loop;
 for r in select value from jsonb_array_elements(p_bundle->'bars') loop
  insert into inv_bars values(p_user_id,(r->>'security_id')::uuid,(r->>'date')::date,(r->>'open')::numeric,(r->>'high')::numeric,(r->>'low')::numeric,(r->>'close')::numeric,(r->>'volume')::numeric,r->>'source') on conflict do nothing;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_bundle->'snapshots','[]')) loop
  insert into inv_snapshots values(p_user_id,r->>'currency',(r->>'date')::date,(r->>'value')::numeric,(r->>'cost')::numeric,(r->>'missing')::integer) on conflict do nothing;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_bundle->'mappings','[]')) loop
  if not exists(select 1 from inv_securities where id=(r->>'new_id')::uuid and user_id=p_user_id) then raise exception 'Own import mapping required';end if;
  insert into inv_legacy_map values(p_user_id,r->>'source',r->>'old_id',(r->>'new_id')::uuid) on conflict do nothing;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_bundle->'events','[]')) loop
  insert into inv_events(id,user_id,security_id,kind,data,created_at) values((r->>'id')::uuid,p_user_id,(r->>'security_id')::uuid,r->>'kind',r->'data',(r->>'created_at')::timestamptz) on conflict do nothing;
 end loop;
 return jsonb_build_object('securities',sc,'positions',pc,'reports',rc,'messages',mc,'warnings',p_bundle->'warnings','unresolved',p_bundle->'unresolved');
end $$;
revoke all on function inv_import(uuid,jsonb) from public,anon,authenticated;
grant execute on function inv_import(uuid,jsonb) to service_role;
create or replace function public.inv_monitor_status() returns jsonb language plpgsql security definer set search_path=public as $$
declare n bigint;active_job boolean;begin
 if to_regclass('cron.job') is null then return jsonb_build_object('configured',false,'active',false);end if;
 execute 'select count(*),bool_or(active) from cron.job where jobname=''investition-neubau-news''' into n,active_job;
 return jsonb_build_object('configured',n>0,'active',coalesce(active_job,false));end $$;
revoke all on function inv_monitor_status() from public,anon,authenticated;
grant execute on function inv_monitor_status() to service_role;
commit;
