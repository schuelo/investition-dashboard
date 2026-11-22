-- V42: isolated valuation feed. Does not change analysis, news or Telegram jobs.
begin;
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
