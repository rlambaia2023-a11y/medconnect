-- ConsultaOn · integração Google (Agenda + Gmail) por consultório.
-- O consultório conecta a conta Google dele; a cada consulta nova/remarcada/confirmada/cancelada
-- o banco chama a função "google", que atualiza a Agenda e manda o e-mail ao paciente pelo Gmail.
create extension if not exists pg_net;

-- conta Google sugerida na tela (cada cliente troca pela própria); vazio = padrão de teste do sistema
alter table public.clinics add column if not exists google_email_hint text;
alter table public.appointments add column if not exists gcal_event_id text;

-- tokens do Google: só o servidor (service role) lê. Sem políticas de RLS = nenhum acesso pelo navegador.
create table if not exists public.google_links (
  clinic_id uuid primary key references public.clinics(id) on delete cascade,
  google_email text not null,
  refresh_token text not null,
  calendar_id text not null default 'primary',
  sync_calendar boolean not null default true,
  send_emails boolean not null default true,
  connected_by uuid references auth.users(id) on delete set null,
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_error text
);
alter table public.google_links enable row level security;

-- segredo interno (gatilho → função). Gerado aqui; só o servidor lê.
create table if not exists public.app_secrets (name text primary key, value text not null);
alter table public.app_secrets enable row level security;
insert into public.app_secrets (name, value) values ('google_sync', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (name) do nothing;

-- status para a tela de configuração (sem expor o token)
create or replace function public.google_status(p_clinic uuid)
returns table (connected boolean, google_email text, sync_calendar boolean, send_emails boolean, connected_at timestamptz, last_sync_at timestamptz, last_error text)
language sql stable security definer set search_path = public as $$
  select true, g.google_email, g.sync_calendar, g.send_emails, g.connected_at, g.last_sync_at, g.last_error
  from google_links g
  where g.clinic_id = p_clinic and (p_clinic in (select my_clinic_ids()) or is_master())
$$;
revoke all on function public.google_status(uuid) from public, anon;
grant execute on function public.google_status(uuid) to authenticated;

create or replace function public.google_settings(p_clinic uuid, p_calendar boolean, p_emails boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (p_clinic in (select my_clinic_ids()) or is_master()) then raise exception 'Sem permissão.'; end if;
  update google_links set sync_calendar = coalesce(p_calendar, sync_calendar), send_emails = coalesce(p_emails, send_emails) where clinic_id = p_clinic;
end $$;
revoke all on function public.google_settings(uuid, boolean, boolean) from public, anon;
grant execute on function public.google_settings(uuid, boolean, boolean) to authenticated;

-- gatilho: avisa a função "google" (assíncrono, não atrasa o agendamento)
create or replace function public.appt_google_notify() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare sec text; kind text;
begin
  if not exists (select 1 from google_links where clinic_id = new.clinic_id) then return new; end if;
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
  raise warning 'google notify: %', sqlerrm; -- nunca impede o agendamento
  return new;
end $$;
drop trigger if exists appt_google on public.appointments;
create trigger appt_google after insert or update of status, starts_at, ends_at on public.appointments
for each row execute function public.appt_google_notify();
