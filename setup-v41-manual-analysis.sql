-- V41: separate display settings and news-only monitoring. No price, holdings or schedule changes.
begin;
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
commit;
