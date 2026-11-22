-- V42.0.0 additive update of an existing installation. Preserves data and schedules.
-- setup-v42-depotupdate.sql; not a bootstrap of an empty database.
begin;

-- setup-v38-investment-review.sql
-- Additive V38 upgrade from a working V36/V37. Existing depot, cron and alerts are preserved.

create table if not exists public.investment_assets (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 symbol text not null, currency text not null, company text not null default '', config jsonb not null default '{}',
 enabled boolean not null default false, is_portfolio boolean not null default false,
 state jsonb not null default '{}', latest_review_id uuid, analysis_at timestamptz, checked_at timestamptz,
 next_check_at timestamptz not null default now(), last_key text, created_at timestamptz not null default now(),
 unique(user_id,symbol,currency), unique(id,user_id)
);
create table if not exists public.investment_reviews (
 id uuid primary key default gen_random_uuid(), user_id uuid not null, asset_id uuid not null,
 request_id uuid not null, created_at timestamptz not null default now(), snapshot jsonb not null,
 foreign key(asset_id,user_id) references public.investment_assets(id,user_id) on delete cascade,
 unique(user_id,request_id), unique(id,asset_id,user_id)
);
create table if not exists public.investment_position_links (
 user_id uuid not null references auth.users(id) on delete cascade,position_id uuid not null,asset_id uuid not null,
 primary key(user_id,position_id),foreign key(asset_id,user_id) references public.investment_assets(id,user_id) on delete cascade
);
create table if not exists public.investment_monitor_health (
 id boolean primary key default true check(id),last_run_at timestamptz not null,checked integer not null default 0
);
alter table public.investment_monitor_health enable row level security;
revoke all on public.investment_monitor_health from public,anon,authenticated;
grant all on public.investment_monitor_health to service_role;
create table if not exists public.investment_market_cache (
 user_id uuid not null references auth.users(id) on delete cascade,symbol text not null,currency text not null,
 source text not null check(source in ('stored','csv','alphavantage','eodhd','independent')),
 snapshot jsonb not null,updated_at timestamptz not null default now(),primary key(user_id,symbol,currency,source)
);
create table if not exists public.investment_operation_locks (
 user_id uuid not null,asset_id uuid not null,kind text not null check(kind in ('review','chat')),
 token uuid not null,expires_at timestamptz not null,
 primary key(user_id,asset_id,kind),foreign key(asset_id,user_id) references public.investment_assets(id,user_id) on delete cascade
);
create table if not exists public.investment_review_usage (
 user_id uuid not null references auth.users(id) on delete cascade,usage_date date not null,kind text not null,
 runs integer not null,primary key(user_id,usage_date,kind)
);
create table if not exists public.investment_chat_messages (
 id uuid primary key default gen_random_uuid(),sequence bigint generated always as identity,user_id uuid not null,asset_id uuid not null,review_id uuid,
 request_id uuid not null,role text not null check(role in ('user','assistant','note','external')),
 content text not null check(length(content) between 1 and 12000),provider text not null default 'none',
 model text,evidence_ids jsonb not null default '[]',is_error boolean not null default false,created_at timestamptz not null default now(),
 foreign key(asset_id,user_id) references public.investment_assets(id,user_id) on delete cascade,
 foreign key(review_id,asset_id,user_id) references public.investment_reviews(id,asset_id,user_id),unique(user_id,request_id,role)
);
create index if not exists investment_reviews_owner_asset on public.investment_reviews(user_id,asset_id,created_at desc);
create index if not exists investment_chat_owner_asset on public.investment_chat_messages(user_id,asset_id,created_at);
create index if not exists investment_assets_due on public.investment_assets(next_check_at) where enabled;
do $$ declare t text; begin
 foreach t in array array['investment_assets','investment_reviews','investment_position_links','investment_market_cache','investment_operation_locks','investment_review_usage','investment_chat_messages'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
 foreach t in array array['investment_assets','investment_reviews','investment_chat_messages'] loop
  execute format('drop policy if exists investment_owner_read on public.%I',t);
  execute format('create policy investment_owner_read on public.%I for select to authenticated using(user_id=auth.uid())',t);
  execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;
create or replace function public.claim_investment_operation(p_user_id uuid,p_asset_id uuid,p_kind text,p_token uuid)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare allowed boolean;
begin
 if p_kind not in ('review','chat') or not exists(select 1 from investment_assets where id=p_asset_id and user_id=p_user_id) then return false;end if;
 insert into investment_operation_locks(user_id,asset_id,kind,token,expires_at)
 values(p_user_id,p_asset_id,p_kind,p_token,now()+interval '2 minutes')
 on conflict(user_id,asset_id,kind) do update set token=excluded.token,expires_at=excluded.expires_at
 where investment_operation_locks.expires_at<now() returning true into allowed;
 return coalesce(allowed,false);
end $$;
create or replace function public.reserve_investment_operation(p_user_id uuid,p_kind text)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare allowed boolean; maximum integer;
begin
 maximum=case p_kind when 'review' then 40 when 'chat' then 20 else 0 end;
 if maximum=0 then return false;end if;
 insert into investment_review_usage(user_id,usage_date,kind,runs) values(p_user_id,(now() at time zone 'utc')::date,p_kind,1)
 on conflict(user_id,usage_date,kind) do update set runs=investment_review_usage.runs+1
 where investment_review_usage.runs<maximum returning true into allowed;
 return coalesce(allowed,false);
end $$;
create or replace function public.commit_investment_review(p_user_id uuid,p_asset_id uuid,p_token uuid,p_request_id uuid,p_snapshot jsonb,p_key text)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare a investment_assets; rid uuid; stamp timestamptz;
begin
 select * into a from investment_assets where id=p_asset_id and user_id=p_user_id for update;
 if a.id is null or not exists(select 1 from investment_operation_locks where user_id=p_user_id and asset_id=p_asset_id and kind='review' and token=p_token and expires_at>now()) then raise exception 'Review lease expired';end if;
 select id into rid from investment_reviews where user_id=p_user_id and request_id=p_request_id;
 if rid is not null then return rid;end if;
 rid=a.latest_review_id;stamp=a.analysis_at;
 if a.last_key is distinct from p_key or rid is null then
  insert into investment_reviews(user_id,asset_id,request_id,snapshot) values(p_user_id,p_asset_id,p_request_id,p_snapshot) returning id into rid;
  if p_snapshot->'decision'->>'current'='true' and p_snapshot->'analysis' is not null and p_snapshot->'analysis'<>'null'::jsonb then stamp=(p_snapshot->>'created_at')::timestamptz;end if;
 end if;
 update investment_assets set latest_review_id=rid,analysis_at=stamp,checked_at=now(),next_check_at=now()+interval '30 minutes',last_key=p_key,
 state=jsonb_build_object('price',coalesce(nullif(p_snapshot->'price','null'::jsonb),a.state->'price'),
 'price_date',case when p_snapshot->>'price' is not null then p_snapshot->'price_date' else a.state->'price_date' end,
 'provider',case when p_snapshot->>'price' is not null then p_snapshot->'provider' else a.state->'provider' end,'quote',p_snapshot->'quote',
 'decision',p_snapshot->'decision','news',p_snapshot->'news','last_attempt',coalesce(nullif(p_snapshot->'attempt','null'::jsonb),a.state->'last_attempt'),'warnings',p_snapshot->'warnings')
 where id=p_asset_id and user_id=p_user_id;
 return rid;
end $$;
create or replace function public.commit_investment_chat(p_user_id uuid,p_asset_id uuid,p_token uuid,p_request_id uuid,p_review_id uuid,p_content text,p_answer jsonb)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not exists(select 1 from investment_operation_locks where user_id=p_user_id and asset_id=p_asset_id and kind='chat' and token=p_token and expires_at>now()) then raise exception 'Chat lease expired';end if;
 if p_review_id is not null and not exists(select 1 from investment_reviews where id=p_review_id and asset_id=p_asset_id and user_id=p_user_id) then raise exception 'Foreign review';end if;
 insert into investment_chat_messages(user_id,asset_id,review_id,request_id,role,content) values(p_user_id,p_asset_id,p_review_id,p_request_id,'user',p_content) on conflict(user_id,request_id,role) do nothing;
 insert into investment_chat_messages(user_id,asset_id,review_id,request_id,role,content,provider,model,evidence_ids,is_error)
 values(p_user_id,p_asset_id,p_review_id,p_request_id,'assistant',p_answer->>'answer',coalesce(p_answer->>'provider','none'),p_answer->>'model',coalesce(p_answer->'evidence_ids','[]'::jsonb),coalesce((p_answer->>'is_error')::boolean,false)) on conflict(user_id,request_id,role) do nothing;
end $$;
revoke all on function public.claim_investment_operation(uuid,uuid,text,uuid),public.reserve_investment_operation(uuid,text),public.commit_investment_review(uuid,uuid,uuid,uuid,jsonb,text),public.commit_investment_chat(uuid,uuid,uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.claim_investment_operation(uuid,uuid,text,uuid),public.reserve_investment_operation(uuid,text),public.commit_investment_review(uuid,uuid,uuid,uuid,jsonb,text),public.commit_investment_chat(uuid,uuid,uuid,uuid,uuid,text,jsonb) to service_role;
-- Global protection for the additional Alpha Vantage key; never pooled with EODHD.
create table if not exists public.alphavantage_data_usage(usage_date date primary key,runs integer not null check(runs between 1 and 25));
alter table public.alphavantage_data_usage enable row level security;
revoke all on public.alphavantage_data_usage from public,anon,authenticated;
grant all on public.alphavantage_data_usage to service_role;
create or replace function public.reserve_alphavantage_call(p_calls integer default 1)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare allowed boolean;
begin
 if p_calls is null or p_calls<>1 then return false;end if;
 insert into alphavantage_data_usage(usage_date,runs) values((now() at time zone 'utc')::date,1)
 on conflict(usage_date) do update set runs=alphavantage_data_usage.runs+1 where alphavantage_data_usage.runs<25 returning true into allowed;
 return coalesce(allowed,false);
end $$;
revoke all on function public.reserve_alphavantage_call(integer) from public,anon,authenticated;
grant execute on function public.reserve_alphavantage_call(integer) to service_role;

-- setup-v39-direct.sql
-- V39 additive upgrade after setup-v38-investment-review.sql.
-- Existing reports/messages and the V38 cron job are retained.

do $$
begin
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='investment_assets' and column_name='watchlisted') then
  alter table public.investment_assets add column watchlisted boolean not null default false;
  update public.investment_assets set watchlisted=true where not is_portfolio;
 end if;
end $$;
comment on column public.investment_assets.watchlisted is 'Own watchlist membership; false preserves analysis and chat history.';
create table if not exists public.investment_portfolio_marks (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 currency text not null,recorded_at timestamptz not null default now(),amount numeric not null check(amount>=0),
 cost_basis numeric,missing integer not null default 0,stale integer not null default 0,positions integer not null,
 price_dates jsonb not null,fingerprint text not null,unique(user_id,currency,fingerprint)
);
alter table public.investment_portfolio_marks enable row level security;
drop policy if exists investment_marks_own_read on public.investment_portfolio_marks;
create policy investment_marks_own_read on public.investment_portfolio_marks for select to authenticated using(user_id=auth.uid());
revoke all on public.investment_portfolio_marks from public,anon,authenticated;
grant select on public.investment_portfolio_marks to authenticated;
grant all on public.investment_portfolio_marks to service_role;
create table if not exists public.investment_news_cache (
 user_id uuid not null,asset_id uuid not null,query text not null,sources jsonb not null default '[]',
 status text not null,fetched_at timestamptz,attempted_at timestamptz,expires_at timestamptz not null,error text,
 primary key(user_id,asset_id),foreign key(asset_id,user_id) references public.investment_assets(id,user_id) on delete cascade
);
alter table public.investment_news_cache enable row level security;
revoke all on public.investment_news_cache from public,anon,authenticated;
grant all on public.investment_news_cache to service_role;

-- setup-v39-1-depotfix.sql
-- V39.1: additive bridge from saved legacy plans plus transactional real-position editing.

-- Earlier depot schemas may not contain these editable fields. Null leaves unknown legacy values unknown.
alter table public.depot_positions add column if not exists quantity numeric;
alter table public.depot_positions add column if not exists average_entry_price numeric;
alter table public.depot_positions add column if not exists direction text;
alter table public.depot_positions add column if not exists instrument_type text;
alter table public.investment_assets add column if not exists legacy_trade_ids uuid[] not null default '{}';
create index if not exists investment_legacy_plan_ids on public.investment_assets using gin(legacy_trade_ids);
create table if not exists public.investment_holding_requests(
 user_id uuid not null references auth.users(id) on delete cascade,request_id uuid not null,asset_id uuid not null,
 input jsonb not null,result jsonb not null,created_at timestamptz not null default now(),primary key(user_id,request_id),
 foreign key(asset_id,user_id) references public.investment_assets(id,user_id) on delete cascade
);
alter table public.investment_holding_requests enable row level security;
revoke all on public.investment_holding_requests from public,anon,authenticated;
grant all on public.investment_holding_requests to service_role;
-- Serialize lease acquisition with holding writes on the same asset row.
create or replace function public.claim_investment_operation(p_user_id uuid,p_asset_id uuid,p_kind text,p_token uuid)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare allowed boolean;
begin
 if p_kind not in ('review','chat') then return false;end if;
 perform 1 from investment_assets where id=p_asset_id and user_id=p_user_id for update;
 if not found then return false;end if;
 insert into investment_operation_locks(user_id,asset_id,kind,token,expires_at)
 values(p_user_id,p_asset_id,p_kind,p_token,now()+interval '2 minutes')
 on conflict(user_id,asset_id,kind) do update set token=excluded.token,expires_at=excluded.expires_at
 where investment_operation_locks.expires_at<now() returning true into allowed;
 return coalesce(allowed,false);
end $$;
revoke all on function public.claim_investment_operation(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.claim_investment_operation(uuid,uuid,text,uuid) to service_role;
create or replace function public.save_investment_holding(
 p_user_id uuid,p_asset_id uuid,p_request_id uuid,p_position_id uuid default null,p_legacy_trade_id uuid default null,
 p_quantity numeric default null,p_entry numeric default null,p_direction text default 'Long',p_type text default 'Aktie',p_close boolean default false
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare a investment_assets; d depot_positions; t trade_plans; pid uuid; payload jsonb; answer jsonb; receipt investment_holding_requests;
begin
 select * into a from investment_assets where id=p_asset_id and user_id=p_user_id for update;
 if a.id is null or p_request_id is null then raise exception 'Own asset or request reference missing';end if;
 payload=jsonb_build_object('position_id',p_position_id,'legacy_trade_id',p_legacy_trade_id,'quantity',p_quantity,'entry',p_entry,'direction',p_direction,'type',p_type,'close',p_close);
 select * into receipt from investment_holding_requests where user_id=p_user_id and request_id=p_request_id;
 if found then
  if receipt.asset_id<>a.id or receipt.input is distinct from payload then raise exception 'Request reference already used';end if;
  return receipt.result;
 end if;
 if exists(select 1 from investment_operation_locks where user_id=p_user_id and asset_id=p_asset_id and kind='review' and expires_at>now()) then raise exception 'Review in progress';end if;
 if p_close and p_position_id is null then
  select * into t from trade_plans where id=p_legacy_trade_id and user_id=p_user_id and id=any(a.legacy_trade_ids) for update;
  if t.id is null or t.quantity is null or t.quantity<=0 or lower(coalesce(t.instrument_type,'')) not in ('aktie','etf','stock','equity') or lower(coalesce(t.status,'')) not in ('position offen','teilverkauf','open','partially sold') then raise exception 'Own open legacy holding missing';end if;
  if exists(select 1 from depot_positions where user_id=p_user_id and trade_id=t.id) then raise exception 'Holding already migrated; reload positions';end if;
  update trade_plans set status='Geschlossen',monitoring_enabled=false where id=t.id and user_id=p_user_id;
  answer=jsonb_build_object('legacy_trade_id',t.id,'is_open',false);
  insert into investment_holding_requests(user_id,request_id,asset_id,input,result) values(p_user_id,p_request_id,a.id,payload,answer);
  return answer;
 end if;
 pid=coalesce(p_position_id,p_request_id);
 select * into d from depot_positions where id=pid and user_id=p_user_id for update;
 if p_position_id is not null and d.id is null then raise exception 'Own position missing';end if;
 if d.id is not null and not (
  exists(select 1 from investment_position_links l where l.user_id=p_user_id and l.position_id=d.id and l.asset_id=a.id)
  or (coalesce(d.currency,'')=a.currency and d.symbol=a.symbol)
  or exists(select 1 from trade_plans x where x.id=d.trade_id and x.user_id=p_user_id and x.market_symbol=a.symbol and coalesce(d.currency,x.currency)=a.currency)
 ) then raise exception 'Position identity mismatch';end if;
 if p_close then
  if d.id is null then raise exception 'Own position missing';end if;
  update depot_positions set is_open=false where id=d.id and user_id=p_user_id;
  if d.trade_id is not null and not exists(select 1 from depot_positions where trade_id=d.trade_id and user_id=p_user_id and is_open is not false) then
   update trade_plans set status='Geschlossen',monitoring_enabled=false where id=d.trade_id and user_id=p_user_id;
  end if;
  answer=jsonb_build_object('id',d.id,'is_open',false);
  insert into investment_holding_requests(user_id,request_id,asset_id,input,result) values(p_user_id,p_request_id,a.id,payload,answer);
  return answer;
 end if;
 if p_quantity is null or p_quantity<=0 or p_quantity>1000000000 or p_entry is null or p_entry<=0 or p_entry>1000000000 or p_quantity::text in ('NaN','Infinity','-Infinity') or p_entry::text in ('NaN','Infinity','-Infinity') then raise exception 'Positive actual quantity and entry price required';end if;
 if p_direction is null or p_type is null or p_direction not in ('Long','Short') or p_type not in ('Aktie','ETF') then raise exception 'Unsupported holding type';end if;
 if d.id is not null then t.id=d.trade_id;
 elsif p_legacy_trade_id is not null then
  select * into t from trade_plans where id=p_legacy_trade_id and user_id=p_user_id and id=any(a.legacy_trade_ids) for update;
  if t.id is null or lower(coalesce(t.instrument_type,'')) not in ('aktie','etf','stock','equity') or (nullif(t.currency,'') is not null and t.currency<>a.currency) then raise exception 'Own equity plan missing';end if;
 else
  insert into trade_plans(user_id,name,symbol,market_symbol,currency,instrument_type,direction,status,monitoring_enabled)
  values(p_user_id,a.company,a.symbol,a.symbol,a.currency,p_type,p_direction,'Position offen',false) returning id into t.id;
 end if;
 if d.id is null then
  insert into depot_positions(id,user_id,trade_id,name,symbol,currency,instrument_type,direction,quantity,average_entry_price,is_open)
  values(pid,p_user_id,t.id,a.company,a.symbol,a.currency,p_type,p_direction,p_quantity,p_entry,true);
 else
  update depot_positions set quantity=p_quantity,average_entry_price=p_entry,direction=p_direction,instrument_type=p_type,is_open=true where id=pid and user_id=p_user_id;
 end if;
 insert into investment_position_links(user_id,position_id,asset_id) values(p_user_id,pid,a.id) on conflict(user_id,position_id) do update set asset_id=excluded.asset_id;
 update investment_assets set is_portfolio=true,enabled=true,legacy_trade_ids=case when t.id is null then legacy_trade_ids else array(select distinct unnest(legacy_trade_ids||array[t.id])) end,
 state=state||jsonb_build_object('plan_pending',true) where id=a.id and user_id=p_user_id;
 answer=jsonb_build_object('id',pid,'trade_id',t.id,'is_open',true);
 insert into investment_holding_requests(user_id,request_id,asset_id,input,result) values(p_user_id,p_request_id,a.id,payload,answer);
 return answer;
end $$;
revoke all on function public.save_investment_holding(uuid,uuid,uuid,uuid,uuid,numeric,numeric,text,text,boolean) from public,anon,authenticated;
grant execute on function public.save_investment_holding(uuid,uuid,uuid,uuid,uuid,numeric,numeric,text,text,boolean) to service_role;

-- setup-v39-2-depot.sql
-- V39.2 after the V39.1 migration: direct, atomic position entry without quote providers or analysis.

alter table public.depot_positions add column if not exists entry_date date;
alter table public.investment_assets add column if not exists valuation_override jsonb;
create table if not exists public.investment_depot_requests(
 user_id uuid not null references auth.users(id) on delete cascade,request_id uuid not null,
 input jsonb not null,result jsonb not null,created_at timestamptz not null default now(),primary key(user_id,request_id)
);
alter table public.investment_depot_requests enable row level security;
revoke all on public.investment_depot_requests from public,anon,authenticated;
grant all on public.investment_depot_requests to service_role;
create or replace function public.save_depot_position(
 p_user_id uuid,p_request_id uuid,p_asset_id uuid default null,p_symbol text default null,p_currency text default null,p_company text default null,
 p_wkn text default null,p_isin text default null,p_position_id uuid default null,p_legacy_trade_id uuid default null,
 p_quantity numeric default null,p_entry numeric default null,p_direction text default 'Long',p_type text default 'Aktie',p_entry_date date default null,
 p_valuation_mode text default 'keep',p_manual_price numeric default null,p_manual_price_date date default null,p_close boolean default false,p_additional_confirmed boolean default false
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare a investment_assets; prior investment_depot_requests; payload jsonb; saved jsonb; answer jsonb; pid uuid; legacy_id uuid; keep_disabled boolean;
begin
 if p_user_id is null or p_request_id is null then raise exception 'Owner or request missing';end if;
 payload=jsonb_build_object('asset_id',p_asset_id,'symbol',p_symbol,'currency',p_currency,'company',p_company,'wkn',p_wkn,'isin',p_isin,
  'position_id',p_position_id,'legacy_trade_id',p_legacy_trade_id,'quantity',p_quantity,'entry',p_entry,'direction',p_direction,'type',p_type,
  'entry_date',p_entry_date,'valuation_mode',p_valuation_mode,'manual_price',p_manual_price,'manual_price_date',p_manual_price_date,'close',p_close,'additional_confirmed',p_additional_confirmed);
 select * into prior from investment_depot_requests where user_id=p_user_id and request_id=p_request_id;
 if found then
  if prior.input is distinct from payload then raise exception 'Request reference already used';end if;
  return prior.result;
 end if;
 if p_symbol is null or p_symbol !~ '^[A-Z0-9_^+\-]{1,25}\.[A-Z0-9]{1,12}$' or p_currency is null or p_currency not in ('EUR','USD','GBP','GBX','CHF','JPY','KRW','CNY','HKD','SEK','AUD','CAD','INR') then raise exception 'Exact security and currency required';end if;
 if p_entry_date>(now() at time zone 'Europe/Berlin')::date then raise exception 'Entry date in future';end if;
 if p_valuation_mode is null or p_valuation_mode not in ('keep','market','manual') then raise exception 'Invalid valuation mode';end if;
 if p_valuation_mode='manual' and (p_manual_price is null or p_manual_price<=0 or p_manual_price>1000000000 or p_manual_price::text in ('NaN','Infinity','-Infinity') or p_manual_price_date is null or p_manual_price_date>(now() at time zone 'Europe/Berlin')::date) then raise exception 'Valid manual price and date required';end if;
 if p_asset_id is not null then
  select * into a from investment_assets where id=p_asset_id and user_id=p_user_id for update;
  if a.id is null then raise exception 'Own asset missing';end if;
  if a.symbol<>p_symbol or a.currency<>p_currency then raise exception 'Asset identity mismatch';end if;
 else
  insert into investment_assets(user_id,symbol,currency,company,config,is_portfolio,watchlisted,enabled)
  values(p_user_id,p_symbol,p_currency,coalesce(nullif(p_company,''),p_symbol),jsonb_build_object('symbol',p_symbol,'currency',p_currency,'company',coalesce(p_company,p_symbol),'source','stored','wkn',p_wkn,'isin',p_isin),false,false,false)
  on conflict(user_id,symbol,currency) do nothing;
  select * into a from investment_assets where user_id=p_user_id and symbol=p_symbol and currency=p_currency for update;
 end if;
 select * into prior from investment_depot_requests where user_id=p_user_id and request_id=p_request_id;
 if found then
  if prior.input is distinct from payload then raise exception 'Request reference already used';end if;
  return prior.result;
 end if;
 if not p_close and p_position_id is null and not coalesce(p_additional_confirmed,false)
 and not exists(select 1 from trade_plans t where t.id=p_legacy_trade_id and t.user_id=p_user_id and t.id=any(a.legacy_trade_ids) and lower(coalesce(t.status,'')) in ('position offen','teilverkauf','open','partially sold') and t.quantity>0 and not exists(select 1 from depot_positions d where d.user_id=p_user_id and d.trade_id=t.id))
 and exists(select 1 from depot_positions d left join trade_plans t on t.id=d.trade_id and t.user_id=d.user_id where d.user_id=p_user_id and d.is_open is not false and d.id<>p_request_id and (
  exists(select 1 from investment_position_links l where l.user_id=p_user_id and l.position_id=d.id and l.asset_id=a.id)
  or (coalesce(d.currency,t.currency)=a.currency and (d.symbol=a.symbol or t.market_symbol=a.symbol or t.id=any(a.legacy_trade_ids)))
 )) then raise exception 'Additional position requires confirmation';end if;
 keep_disabled=a.is_portfolio and not a.enabled;
 legacy_id=p_legacy_trade_id;
 if not p_close and p_position_id is null and legacy_id is null then
  -- Old base tables may require an explicit id rather than supplying a UUID default.
  legacy_id=gen_random_uuid();
  insert into trade_plans(id,user_id,name,symbol,market_symbol,currency,instrument_type,direction,status,monitoring_enabled)
  values(legacy_id,p_user_id,coalesce(nullif(p_company,''),a.company),case when p_symbol like '%.XETRA' then 'XETR:'||split_part(p_symbol,'.',1) else p_symbol end,p_symbol,p_currency,p_type,p_direction,'Position offen',false);
  update investment_assets set legacy_trade_ids=legacy_trade_ids||array[legacy_id] where id=a.id and user_id=p_user_id;
 end if;
 saved=save_investment_holding(p_user_id,a.id,p_request_id,p_position_id,legacy_id,p_quantity,p_entry,p_direction,p_type,p_close);
 pid=(saved->>'id')::uuid;
 if not p_close then
  update depot_positions set entry_date=p_entry_date where id=pid and user_id=p_user_id;
  update investment_assets set company=coalesce(nullif(p_company,''),company),config=config||jsonb_build_object('wkn',coalesce(p_wkn,''),'isin',coalesce(p_isin,'')),
   enabled=case when keep_disabled then false else enabled end,
   valuation_override=case p_valuation_mode when 'manual' then jsonb_build_object('price',p_manual_price,'price_date',p_manual_price_date,'source','manual','recorded_at',now()) when 'market' then null else valuation_override end
  where id=a.id and user_id=p_user_id;
 end if;
 select * into a from investment_assets where id=a.id and user_id=p_user_id;
 answer=saved||jsonb_build_object('asset_id',a.id,'asset',to_jsonb(a),'saved',true);
 insert into investment_depot_requests(user_id,request_id,input,result) values(p_user_id,p_request_id,payload,answer);
 return answer;
end $$;
revoke all on function public.save_depot_position(uuid,uuid,uuid,text,text,text,text,text,uuid,uuid,numeric,numeric,text,text,date,text,numeric,date,boolean,boolean) from public,anon,authenticated;
grant execute on function public.save_depot_position(uuid,uuid,uuid,text,text,text,text,text,uuid,uuid,numeric,numeric,text,text,date,text,numeric,date,boolean,boolean) to service_role;

-- setup-v40-production.sql
-- Additive V40 update after V39.2+. Keeps existing positions, analysis and news jobs.

alter table public.investment_assets add column if not exists archived_at timestamptz;
alter table public.investment_assets add column if not exists quote_status jsonb not null default '{}'::jsonb;
create table if not exists public.investment_position_events(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 asset_id uuid references public.investment_assets(id) on delete set null,position_id uuid,symbol text not null,currency text not null,
 kind text not null check(kind in ('created','changed','closed','removed')),
 before_data jsonb,after_data jsonb,created_at timestamptz not null default now(),transaction_id bigint not null default txid_current(),
 unique(user_id,position_id,transaction_id)
);
create index if not exists investment_events_owner_asset on public.investment_position_events(user_id,asset_id,created_at desc);
alter table public.investment_position_events enable row level security;
drop policy if exists investment_position_events_read on public.investment_position_events;
create policy investment_position_events_read on public.investment_position_events for select to authenticated using(user_id=auth.uid());
revoke all on public.investment_position_events from public,anon,authenticated;
grant select on public.investment_position_events to authenticated;
grant all on public.investment_position_events to service_role;
create or replace function public.record_investment_position_event() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare before_row jsonb; after_row jsonb; owner_id uuid; security_id uuid; sym text; cur text; event_kind text;
begin
 if tg_op='UPDATE' and row(new.quantity,new.average_entry_price,new.is_open,new.entry_date,new.direction,new.instrument_type) is not distinct from row(old.quantity,old.average_entry_price,old.is_open,old.entry_date,old.direction,old.instrument_type) then return new;end if;
 before_row=case when tg_op='INSERT' then null else to_jsonb(old) end;
 after_row=case when tg_op='DELETE' then null else to_jsonb(new) end;
 owner_id=coalesce((after_row->>'user_id')::uuid,(before_row->>'user_id')::uuid);
 sym=coalesce(after_row->>'symbol',before_row->>'symbol');cur=coalesce(after_row->>'currency',before_row->>'currency');
 select a.id into security_id from investment_assets a where a.user_id=owner_id and a.symbol=sym and a.currency=cur limit 1;
 if security_id is null then return coalesce(new,old);end if;
 event_kind=case when tg_op='INSERT' then 'created' when tg_op='DELETE' then 'removed' when new.is_open is false and old.is_open is not false then 'closed' else 'changed' end;
 insert into investment_position_events(user_id,asset_id,position_id,symbol,currency,kind,before_data,after_data)
 values(owner_id,security_id,coalesce((after_row->>'id')::uuid,(before_row->>'id')::uuid),sym,cur,event_kind,
  case when before_row is null then null else jsonb_build_object('quantity',before_row->'quantity','average_entry_price',before_row->'average_entry_price','is_open',before_row->'is_open','entry_date',before_row->'entry_date') end,
  case when after_row is null then null else jsonb_build_object('quantity',after_row->'quantity','average_entry_price',after_row->'average_entry_price','is_open',after_row->'is_open','entry_date',after_row->'entry_date') end)
 on conflict(user_id,position_id,transaction_id) do update set after_data=excluded.after_data,kind=case when investment_position_events.kind='created' then 'created' else excluded.kind end;
 return coalesce(new,old);
end $$;
revoke all on function public.record_investment_position_event() from public,anon,authenticated;
drop trigger if exists investition_position_audit on public.depot_positions;
create trigger investition_position_audit after insert or update or delete on public.depot_positions for each row execute function public.record_investment_position_event();
create or replace function public.record_legacy_investment_event() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare security_id uuid; old_open boolean; new_open boolean;
begin
 if exists(select 1 from depot_positions where user_id=new.user_id and trade_id=new.id) then return new;end if;
 old_open=lower(coalesce(old.status,'')) in ('position offen','teilverkauf','open','partially sold');
 new_open=lower(coalesce(new.status,'')) in ('position offen','teilverkauf','open','partially sold');
 if not old_open or (old.quantity is not distinct from new.quantity and old_open=new_open) then return new;end if;
 select id into security_id from investment_assets where user_id=new.user_id and new.id=any(legacy_trade_ids) and currency=coalesce(new.currency,currency) limit 1;
 if security_id is null then return new;end if;
 insert into investment_position_events(user_id,asset_id,symbol,currency,kind,before_data,after_data)
 select new.user_id,id,symbol,currency,case when new_open then 'changed' else 'closed' end,
 jsonb_build_object('quantity',old.quantity,'is_open',true),jsonb_build_object('quantity',new.quantity,'is_open',new_open)
 from investment_assets where id=security_id;
 return new;
end $$;
revoke all on function public.record_legacy_investment_event() from public,anon,authenticated;
drop trigger if exists investition_legacy_audit on public.trade_plans;
create trigger investition_legacy_audit after update on public.trade_plans for each row execute function public.record_legacy_investment_event();
create table if not exists public.investment_monitor_runs(
 user_id uuid primary key references auth.users(id) on delete cascade,last_run_at timestamptz not null,checked integer not null default 0,failed integer not null default 0
);
alter table public.investment_monitor_runs enable row level security;
revoke all on public.investment_monitor_runs from public,anon,authenticated;
grant all on public.investment_monitor_runs to service_role;
create or replace function public.archive_investment_asset(p_user_id uuid,p_asset_id uuid,p_request_id uuid,p_confirm boolean)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare a investment_assets; prior investment_depot_requests; row_data record; answer jsonb; payload jsonb; n integer=0;
begin
 if p_user_id is null or p_request_id is null or p_confirm is not true then raise exception 'Explicit owner and confirmation required';end if;
 select * into a from investment_assets where id=p_asset_id and user_id=p_user_id for update;
 if a.id is null then raise exception 'Own asset missing';end if;
 payload=jsonb_build_object('action','archive_asset','asset_id',p_asset_id);
 select * into prior from investment_depot_requests where user_id=p_user_id and request_id=p_request_id;
 if found then
  if prior.input is distinct from payload then raise exception 'Request reference already used';end if;
  return prior.result;
 end if;
 if exists(select 1 from investment_operation_locks where user_id=p_user_id and asset_id=p_asset_id and expires_at>now()) then raise exception 'Operation in progress';end if;
 for row_data in select d.id from depot_positions d left join trade_plans t on t.id=d.trade_id and t.user_id=d.user_id
  where d.user_id=p_user_id and d.is_open is not false and (
   exists(select 1 from investment_position_links l where l.user_id=p_user_id and l.position_id=d.id and l.asset_id=p_asset_id)
   or (coalesce(d.currency,t.currency)=a.currency and (d.symbol=a.symbol or t.market_symbol=a.symbol)))
 loop
  perform save_investment_holding(p_user_id,p_asset_id,gen_random_uuid(),row_data.id,null,null,null,'Long','Aktie',true);n=n+1;
 end loop;
 for row_data in select t.id from trade_plans t where t.user_id=p_user_id and t.id=any(a.legacy_trade_ids)
  and lower(coalesce(t.status,'')) in ('position offen','teilverkauf','open','partially sold') and t.quantity>0 and coalesce(t.currency,a.currency)=a.currency
  and not exists(select 1 from depot_positions d where d.trade_id=t.id and d.user_id=p_user_id)
 loop
  perform save_investment_holding(p_user_id,p_asset_id,gen_random_uuid(),null,row_data.id,null,null,'Long','Aktie',true);n=n+1;
 end loop;
 update investment_assets set is_portfolio=false,watchlisted=false,enabled=false,archived_at=now() where id=p_asset_id and user_id=p_user_id;
 answer=jsonb_build_object('asset_id',p_asset_id,'archived',true,'closed_positions',n);
 insert into investment_depot_requests(user_id,request_id,input,result) values(p_user_id,p_request_id,payload,answer);
 return answer;
end $$;
revoke all on function public.archive_investment_asset(uuid,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.archive_investment_asset(uuid,uuid,uuid,boolean) to service_role;
create or replace function public.investition_scheduler_status() returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer=0; active_jobs integer=0; secret_present boolean=false;
begin
 if to_regclass('cron.job') is null then return jsonb_build_object('configured',false,'active',false,'reason','pg_cron fehlt');end if;
 execute 'select count(*),count(*) filter(where active) from cron.job where jobname=''investition-v38-portfolio-monitor''' into n,active_jobs;
 if to_regclass('vault.secrets') is not null then execute 'select exists(select 1 from vault.secrets where name=''investition_review_cron_secret'')' into secret_present;end if;
 return jsonb_build_object('configured',n>0,'active',active_jobs>0,'jobs',n,'vault_secret_present',secret_present);
end $$;
revoke all on function public.investition_scheduler_status() from public,anon,authenticated;
grant execute on function public.investition_scheduler_status() to service_role;

-- setup-v41-manual-analysis.sql
-- V41: separate display settings and news-only monitoring. No price, holdings or schedule changes.

alter table public.investment_assets
  add column if not exists chart_display jsonb not null default '{}'::jsonb,
  add column if not exists news_monitor jsonb not null default '{}'::jsonb;
do $$
begin
 if not exists(select 1 from pg_constraint where conrelid='public.investment_assets'::regclass and conname='investment_chart_display_object') then
  alter table public.investment_assets add constraint investment_chart_display_object check(jsonb_typeof(chart_display)='object');
 end if;
 if not exists(select 1 from pg_constraint where conrelid='public.investment_assets'::regclass and conname='investment_news_monitor_object') then
  alter table public.investment_assets add constraint investment_news_monitor_object check(jsonb_typeof(news_monitor)='object');
 end if;
end $$;

-- setup-v42-delayed-quotes.sql
-- V42: isolated valuation feed. Does not change analysis, news or Telegram jobs.

alter table public.investment_assets add column if not exists delayed_settings jsonb not null default '{}'::jsonb,
 add column if not exists delayed_quote jsonb not null default '{}'::jsonb,
 add column if not exists delayed_probe jsonb not null default '{}'::jsonb,
 add column if not exists delayed_status jsonb not null default '{}'::jsonb;
create table if not exists public.investment_delayed_polls(user_id uuid not null references auth.users(id) on delete cascade,provider text not null,day date not null,calls integer not null default 0,last_at timestamptz,primary key(user_id,provider,day));
alter table public.investment_delayed_polls enable row level security;
revoke all on public.investment_delayed_polls from public,anon,authenticated;
grant all on public.investment_delayed_polls to service_role;
create or replace function public.reserve_delayed_poll(p_user_id uuid,p_provider text) returns boolean language plpgsql security definer set search_path=public as $$
declare ok boolean;
begin
 if p_provider not in ('xetra','frankfurt') then return false;end if;
 delete from investment_delayed_polls where user_id=p_user_id and day<(now() at time zone 'UTC')::date-14;
 insert into investment_delayed_polls(user_id,provider,day,calls,last_at) values(p_user_id,p_provider,(now() at time zone 'UTC')::date,1,now())
 on conflict(user_id,provider,day) do update set calls=investment_delayed_polls.calls+1,last_at=now()
 where investment_delayed_polls.calls<96 and investment_delayed_polls.last_at<now()-interval '10 minutes' returning true into ok;
 return coalesce(ok,false);
end $$;
create or replace function public.commit_delayed_quote(p_user_id uuid,p_asset_id uuid,p_settings jsonb,p_quote jsonb,p_status jsonb) returns boolean language plpgsql security definer set search_path=public as $$
declare a investment_assets;
begin
 select * into a from investment_assets where id=p_asset_id and user_id=p_user_id for update;
 if not found or a.delayed_settings<>p_settings or a.archived_at is not null then return false;end if;
 if coalesce(a.delayed_status->>'attempted_at','')>coalesce(p_status->>'attempted_at','') then return false;end if;
 if p_quote is not null then
  if not coalesce((p_quote->>'isin'=p_settings->>'isin' and p_quote->>'currency'=a.currency and p_quote->>'mic'=p_settings->>'mic' and p_quote->>'provider'=p_settings->>'provider' and jsonb_typeof(p_quote->'price')='number' and (p_quote->>'price')::numeric>0 and (p_quote->>'price_at')::timestamptz<=now()),false) then raise exception 'Invalid delayed quote';end if;
  if a.delayed_quote->>'price_at'=p_quote->>'price_at' and a.delayed_quote->>'provider'=p_quote->>'provider' and a.delayed_quote->>'isin'=p_quote->>'isin' and a.delayed_quote->>'price'<>p_quote->>'price' then return false;end if;
  if coalesce(a.delayed_quote->>'price_at','')>p_quote->>'price_at' and a.delayed_quote->>'provider'=p_quote->>'provider' and a.delayed_quote->>'isin'=p_quote->>'isin' then p_quote:=a.delayed_quote;end if;
 end if;
 update investment_assets set delayed_quote=coalesce(p_quote,delayed_quote),delayed_status=p_status where id=p_asset_id and user_id=p_user_id;
 return true;
end $$;
revoke all on function public.reserve_delayed_poll(uuid,text),public.commit_delayed_quote(uuid,uuid,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_delayed_poll(uuid,text),public.commit_delayed_quote(uuid,uuid,jsonb,jsonb,jsonb) to service_role;
-- A probe is staging data only. Promotion happens under the asset row lock on explicit save.
create or replace function public.configure_delayed_settings(p_user_id uuid,p_asset_id uuid,p_settings jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare a investment_assets;q jsonb;st jsonb;candidate jsonb;proof boolean:=false;
begin
 select * into a from investment_assets where id=p_asset_id and user_id=p_user_id for update;
 if not found or a.archived_at is not null then return null;end if;
 if not coalesce((p_settings->>'provider' in ('xetra','frankfurt') and p_settings->>'currency'=a.currency and a.currency='EUR' and p_settings->>'mic'=case p_settings->>'provider' when 'xetra' then 'XETR' else 'XFRA' end and p_settings->>'isin' ~ '^[A-Z]{2}[A-Z0-9]{9}[0-9]$' and (coalesce(a.config->>'isin','')='' or a.config->>'isin'=p_settings->>'isin') and p_settings->'confirmed'='true'::jsonb and p_settings->'terms_confirmed'='true'::jsonb and jsonb_typeof(p_settings->'enabled')='boolean'),false) then raise exception 'Invalid delayed settings';end if;
 q:=a.delayed_quote;st:=a.delayed_status;
 if p_settings->'enabled'='true'::jsonb then
  if a.delayed_probe->>'status'='success' then candidate:=a.delayed_probe->'quote';end if;
  if candidate->>'provider'=p_settings->>'provider' and candidate->>'isin'=p_settings->>'isin' and candidate->>'mic'=p_settings->>'mic' and candidate->>'currency'=a.currency and jsonb_typeof(candidate->'price')='number' and (candidate->>'price')::numeric>0 and (candidate->>'price_at')::timestamptz<=now() then
   proof:=true;
   if q->>'provider' is distinct from candidate->>'provider' or q->>'isin' is distinct from candidate->>'isin' or coalesce(q->>'price_at','')<candidate->>'price_at' or q='{}'::jsonb then
    q:=candidate;st:=jsonb_build_object('status','success','attempted_at',a.delayed_probe->>'checked_at','message','Getesteten Kurs ausdrücklich zur Depotbewertung aktiviert');
   elsif q->>'price_at'=candidate->>'price_at' and q->>'price'<>candidate->>'price' then raise exception 'Conflicting delayed prices';end if;
  end if;
  if not proof and not coalesce((st->>'status'='success' and q->>'provider'=p_settings->>'provider' and q->>'isin'=p_settings->>'isin' and q->>'mic'=p_settings->>'mic' and q->>'currency'=a.currency and jsonb_typeof(q->'price')='number' and (q->>'price')::numeric>0 and (q->>'price_at')::timestamptz<=now()),false) then raise exception 'Successful matching probe required';end if;
 end if;
 update investment_assets set delayed_settings=p_settings,delayed_quote=q,delayed_status=st where id=p_asset_id and user_id=p_user_id returning * into a;
 return to_jsonb(a);
end $$;
revoke all on function public.configure_delayed_settings(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.configure_delayed_settings(uuid,uuid,jsonb) to service_role;
create or replace function public.delayed_scheduler_status() returns jsonb language plpgsql security definer set search_path=public as $$
declare n bigint;active_job boolean;
begin
 if to_regclass('cron.job') is null then return jsonb_build_object('configured',false,'active',false);end if;
 execute 'select count(*),bool_or(active) from cron.job where jobname=''investition-v42-quotes''' into n,active_job;
 return jsonb_build_object('configured',n>0,'active',coalesce(active_job,false));
end $$;
revoke all on function public.delayed_scheduler_status() from public,anon,authenticated;
grant execute on function public.delayed_scheduler_status() to service_role;

commit;
