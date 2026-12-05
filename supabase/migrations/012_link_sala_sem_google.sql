-- E-mail com o link da sala para todo consultório: o gatilho chama a função `google` mesmo sem Google conectado
-- (lá o e-mail sai pelo Gmail do consultório ou, sem ele, pela Brevo).
create or replace function public.appt_google_notify()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare sec text; kind text;
begin
  if tg_op = 'INSERT' then kind := 'nova';
  elsif new.status is distinct from old.status then kind := 'status';
  elsif new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then kind := 'horario';
  else return new; end if;
  select value into sec from app_secrets where name = 'google_sync';
  perform net.http_post(
    url := 'https://vfmejfpkmmthswqbvhst.supabase.co/functions/v1/google',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', sec),
    body := jsonb_build_object('action', 'sync', 'appointment_id', new.id, 'kind', kind,
                               'old_status', case when tg_op = 'UPDATE' then old.status end, 'new_status', new.status),
    timeout_milliseconds := 10000);
  return new;
exception when others then
  raise warning 'google notify: %', sqlerrm;
  return new;
end $function$;
