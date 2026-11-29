-- Optional scheduling; the existing RSS/Telegram newsbot functions and jobs are retained.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create or replace function public.inv_install_monitor(p_project_url text) returns jsonb language plpgsql security definer set search_path=public as $$
declare value text;j record;command text;begin
 if p_project_url !~ '^https://[a-z0-9]{20}\.supabase\.co$' then raise exception 'Exact Supabase project URL required';end if;
 if to_regclass('vault.decrypted_secrets') is null then return jsonb_build_object('configured',false,'reason','Vault mit vorhandenem Cron-Secret fehlt. News manuell nutzbar.');end if;
 execute 'select decrypted_secret from vault.decrypted_secrets where name in (''investition_review_cron_secret'',''investition_news_cron_secret'') order by case name when ''investition_review_cron_secret'' then 0 else 1 end limit 1' into value;
 if value is null or length(value)<16 then return jsonb_build_object('configured',false,'reason','Vorhandenes CRON_SECRET einmalig in Vault hinterlegen; kein neues Secret erfunden.');end if;
 if not exists(select 1 from vault.secrets where name='investition_review_cron_secret') then perform vault.create_secret(value,'investition_review_cron_secret','Existing secret reused for Investition');end if;
 command=format($c$select net.http_post(url:=%L,headers:=jsonb_build_object('Content-Type','application/json','x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='investition_review_cron_secret' limit 1)),body:='{"action":"monitor"}'::jsonb,timeout_milliseconds:=120000);$c$,p_project_url||'/functions/v1/investition');
 for j in select jobid from cron.job where jobname='investition-neubau-news' loop perform cron.unschedule(j.jobid);end loop;
 perform cron.schedule('investition-neubau-news','*/15 * * * *',command);
 -- Retire only the superseded dashboard jobs. Do not touch sync-news, alerts or digest jobs.
 for j in select cj.jobid from cron.job cj where cj.jobname='investition-v42-quotes' and cj.command like '%/functions/v1/review-investments%' and cj.command like '%monitor_quotes%' or cj.jobname='investition-v38-portfolio-monitor' and cj.command like '%/functions/v1/review-investments%' and cj.command like '%"action":"monitor"%' loop perform cron.unschedule(j.jobid);end loop;
 return jsonb_build_object('configured',true,'schedule','*/15 * * * *','secret_reused',true);
end $$;
revoke all on function inv_install_monitor(text) from public,anon,authenticated;
grant execute on function inv_install_monitor(text) to service_role;
