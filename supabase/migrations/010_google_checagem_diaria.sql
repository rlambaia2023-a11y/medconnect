-- ConsultaOn · checagem diária da conexão Google de cada consultório (07:00 de Brasília = 10:00 UTC).
-- Se o acesso cair (senha trocada, acesso removido), a função "google" avisa o consultório no sino do sistema.
create or replace function public.google_health_check() returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare sec text;
begin
  if not exists (select 1 from google_links) then return null; end if;
  select value into sec from app_secrets where name = 'google_sync';
  return net.http_post(
    url := 'https://vfmejfpkmmthswqbvhst.supabase.co/functions/v1/google',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', sec),
    body := jsonb_build_object('action', 'health'),
    timeout_milliseconds := 30000);
end $$;
revoke all on function public.google_health_check() from public, anon, authenticated;
select cron.unschedule('consultaon_google_health') where exists (select 1 from cron.job where jobname = 'consultaon_google_health');
select cron.schedule('consultaon_google_health', '0 10 * * *', 'select public.google_health_check()');
