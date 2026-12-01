-- MedConecta: plataforma de atendimento online para médicos autônomos (multi-consultório)
create extension if not exists pg_cron;

create table public.platform_admins (email text primary key);
insert into public.platform_admins values ('mh.cuidarsaude@gmail.com');

create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9][a-z0-9-]{2,40}$'),
  name text not null,                      -- nome exibido (ex.: Consultório Dra. Ana Lima)
  doctor_name text not null,
  council text,                            -- ex.: CRM-BA 12345
  specialty text,
  bio text,
  logo_path text,
  photo_path text,
  color_primary text not null default '#6A1B55' check (color_primary ~ '^#[0-9a-fA-F]{6}$'),
  color_accent text not null default '#C2457A' check (color_accent ~ '^#[0-9a-fA-F]{6}$'),
  whatsapp text, email text, address text, instagram text,
  min_notice_hours int not null default 2 check (min_notice_hours between 0 and 168),
  max_days_ahead int not null default 45 check (max_days_ahead between 1 and 180),
  pay_mode text not null default 'metade' check (pay_mode in ('nenhum','integral','metade')),
  pix_key text, pix_holder text, pay_instructions text,
  first_due_hours int not null default 24 check (first_due_hours between 0 and 240),
  second_due_min int not null default 30 check (second_due_min between 0 and 1440),
  auto_cancel boolean not null default true,
  auto_cancel_min int not null default 20 check (auto_cancel_min between 5 and 1440),
  external_room_url text,                  -- plano B: sala própria (Meet/Zoom)
  plan_status text not null default 'teste' check (plan_status in ('teste','ativo','suspenso')),
  trial_until timestamptz default now() + interval '14 days',
  paid_until date,
  master_notes text,
  owner_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.clinic_members (
  clinic_id uuid references public.clinics(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  role text not null default 'medico' check (role in ('medico','secretaria')),
  name text, email text,
  primary key (clinic_id, user_id)
);

create table public.availability (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null, end_time time not null check (end_time > start_time)
);
create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  starts_at timestamptz not null, ends_at timestamptz not null check (ends_at > starts_at),
  reason text
);
create table public.consult_types (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  name text not null, description text,
  duration_min int not null default 30 check (duration_min between 10 and 240),
  price numeric(12,2) not null default 0 check (price >= 0),
  active boolean not null default true,
  sort int not null default 0
);

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  name text not null, cpf text, birth_date date, email text, phone text, notes text,
  created_at timestamptz not null default now(),
  unique (clinic_id, user_id)
);
create index on public.patients (clinic_id, name);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  consult_type_id uuid references public.consult_types(id) on delete set null,
  type_name text,
  starts_at timestamptz not null, ends_at timestamptz not null check (ends_at > starts_at),
  status text not null default 'aguardando_pagamento' check (status in ('aguardando_pagamento','confirmado','em_atendimento','finalizada','cancelado','faltou')),
  fee numeric(12,2) not null default 0,
  pay_mode text not null default 'nenhum',
  reason text,
  consent_at timestamptz, terms_at timestamptz,
  room_token uuid not null default gen_random_uuid(),
  waiting_since timestamptz, started_at timestamptz, finished_at timestamptz,
  cancelled_at timestamptz, cancel_reason text, auto_cancelled boolean not null default false,
  booked_by_patient boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.appointments (clinic_id, starts_at);
create index on public.appointments (patient_id);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  installment smallint check (installment in (1,2)),
  amount numeric(12,2) not null check (amount > 0),
  file_path text not null,
  status text not null default 'enviado' check (status in ('enviado','confirmado','recusado')),
  response text, reviewed_at timestamptz, reviewed_by uuid,
  sent_by text not null default 'paciente',
  created_at timestamptz not null default now()
);
create table public.consult_notes (
  appointment_id uuid primary key references public.appointments(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  text text not null default '',
  updated_at timestamptz not null default now()
);
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  appointment_id uuid references public.appointments(id) on delete set null,
  title text not null,
  kind text not null default 'documento' check (kind in ('receita','atestado','pedido_exame','laudo','documento','exame_paciente')),
  file_path text not null,
  uploaded_by text not null default 'medico' check (uploaded_by in ('medico','paciente')),
  created_at timestamptz not null default now()
);
create table public.feedback (
  appointment_id uuid primary key references public.appointments(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  ease smallint check (ease between 1 and 5),
  suggestion text,
  created_at timestamptz not null default now()
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  kind text not null, text text not null, link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (clinic_id, created_at desc);

-- ---------- funções de acesso ----------
create or replace function public.is_master() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from platform_admins where email = lower(coalesce(auth.jwt()->>'email',''))) $$;
create or replace function public.my_clinic_ids() returns setof uuid language sql stable security definer set search_path = public as
$$ select clinic_id from clinic_members where user_id = auth.uid() $$;
create or replace function public.my_patient_ids() returns setof uuid language sql stable security definer set search_path = public as
$$ select id from patients where user_id = auth.uid() $$;

alter table public.platform_admins enable row level security;
do $$ declare t text; begin
  foreach t in array array['clinics','clinic_members','availability','blocks','consult_types','patients','appointments','receipts','consult_notes','documents','feedback','notifications'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  foreach t in array array['availability','blocks','consult_types','patients','appointments','receipts','consult_notes','documents','feedback','notifications'] loop
    execute format('create policy staff_all on public.%I for all using (clinic_id in (select my_clinic_ids()) or is_master()) with check (clinic_id in (select my_clinic_ids()) or is_master())', t);
  end loop;
end $$;

create policy pa_self on public.platform_admins for select using (is_master());
create policy staff_read on public.clinics for select using (id in (select my_clinic_ids()) or is_master()
  or id in (select clinic_id from patients where user_id = auth.uid()));
create policy staff_upd on public.clinics for update using (id in (select my_clinic_ids()) or is_master()) with check (id in (select my_clinic_ids()) or is_master());
-- campos de plano só o master altera
create or replace function public._guard_plan() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not is_master() and (new.plan_status is distinct from old.plan_status or new.trial_until is distinct from old.trial_until
     or new.paid_until is distinct from old.paid_until or new.master_notes is distinct from old.master_notes or new.owner_id is distinct from old.owner_id) then
    raise exception 'Somente a administração do MedConecta altera o plano.' using errcode = 'P0001';
  end if;
  new.slug := lower(new.slug);
  return new;
end $$;
create trigger clinics_guard before update on public.clinics for each row execute function public._guard_plan();

create policy members_read on public.clinic_members for select using (clinic_id in (select my_clinic_ids()) or is_master());

-- paciente: lê os próprios dados e consultas
create policy pat_self on public.patients for select using (user_id = auth.uid());
create policy pat_self_upd on public.patients for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy pat_appts on public.appointments for select using (patient_id in (select my_patient_ids()));
create policy pat_types on public.consult_types for select using (clinic_id in (select clinic_id from patients where user_id = auth.uid()));
create policy pat_receipts_r on public.receipts for select using (patient_id in (select my_patient_ids()));
create policy pat_receipts_i on public.receipts for insert with check (patient_id in (select my_patient_ids())
  and status = 'enviado' and reviewed_at is null and sent_by = 'paciente'
  and exists (select 1 from appointments a where a.id = appointment_id and a.patient_id = receipts.patient_id and a.clinic_id = receipts.clinic_id)
  and split_part(file_path,'/',1) = clinic_id::text and split_part(file_path,'/',2) = patient_id::text);
create policy pat_docs_r on public.documents for select using (patient_id in (select my_patient_ids()));
create policy pat_docs_i on public.documents for insert with check (patient_id in (select my_patient_ids()) and uploaded_by = 'paciente' and kind = 'exame_paciente'
  and clinic_id = (select p.clinic_id from patients p where p.id = patient_id)
  and split_part(file_path,'/',1) = clinic_id::text and split_part(file_path,'/',2) = patient_id::text);
create policy pat_docs_d on public.documents for delete using (patient_id in (select my_patient_ids()) and uploaded_by = 'paciente');
create policy pat_fb_r on public.feedback for select using (appointment_id in (select id from appointments where patient_id in (select my_patient_ids())));

-- ---------- regras de pagamento e status ----------
create or replace function public.deposit_required(a public.appointments) returns numeric language sql immutable as
$$ select case a.pay_mode when 'integral' then a.fee when 'metade' then round(a.fee/2, 2) else 0 end $$;

create or replace function public._sync_status(p_appt uuid) returns void language plpgsql security definer set search_path = public as $$
declare a appointments; conf numeric;
begin
  select * into a from appointments where id = p_appt;
  if not found then return; end if;
  select coalesce(sum(amount),0) into conf from receipts where appointment_id = a.id and status = 'confirmado';
  if a.status = 'aguardando_pagamento' and conf >= deposit_required(a) then
    update appointments set status = 'confirmado' where id = a.id;
  elsif a.status = 'confirmado' and a.pay_mode <> 'nenhum' and conf < deposit_required(a) then
    update appointments set status = 'aguardando_pagamento' where id = a.id;
  end if;
end $$;
create or replace function public._receipt_changed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform _sync_status(coalesce(new.appointment_id, old.appointment_id));
  if tg_op = 'INSERT' and new.sent_by = 'paciente' then
    insert into notifications(clinic_id, kind, text, link)
    select new.clinic_id, 'comprovante', 'Comprovante de ' || to_char(new.amount, 'FM999G990D00') || ' enviado por ' || p.name, '#/consulta/' || new.appointment_id
    from patients p where p.id = new.patient_id;
  end if;
  return null;
end $$;
create trigger receipts_sync after insert or update or delete on public.receipts for each row execute function public._receipt_changed();

create or replace function public._appt_notify() returns trigger language plpgsql security definer set search_path = public as $$
declare pn text;
begin
  select name into pn from patients where id = new.patient_id;
  if tg_op = 'INSERT' and new.booked_by_patient then
    insert into notifications(clinic_id, kind, text, link) values (new.clinic_id, 'agendamento',
      pn || ' agendou ' || coalesce(new.type_name,'consulta') || ' para ' || to_char(new.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI'), '#/consulta/' || new.id);
  elsif tg_op = 'UPDATE' and new.status = 'cancelado' and old.status <> 'cancelado' then
    insert into notifications(clinic_id, kind, text, link) values (new.clinic_id, 'cancelamento',
      'Consulta de ' || pn || ' (' || to_char(new.starts_at at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') || ') cancelada' ||
      case when new.auto_cancelled then ' automaticamente por falta de pagamento' else '' end, '#/consulta/' || new.id);
  elsif tg_op = 'UPDATE' and new.waiting_since is not null and old.waiting_since is null then
    insert into notifications(clinic_id, kind, text, link) values (new.clinic_id, 'sala', pn || ' está na sala de espera', '#/consulta/' || new.id);
  end if;
  return null;
end $$;
create trigger appt_notify after insert or update on public.appointments for each row execute function public._appt_notify();

create or replace function public._doc_notify() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.uploaded_by = 'paciente' then
    insert into notifications(clinic_id, kind, text, link)
    select new.clinic_id, 'exame', p.name || ' anexou um exame: ' || new.title, '#/paciente/' || new.patient_id from patients p where p.id = new.patient_id;
  end if;
  return null;
end $$;
create trigger doc_notify after insert on public.documents for each row execute function public._doc_notify();

-- ---------- página pública ----------
create or replace function public._clinic_open(c public.clinics) returns boolean language sql stable as
$$ select c.plan_status = 'ativo' or (c.plan_status = 'teste' and coalesce(c.trial_until, now()) > now()) $$;

create or replace function public.public_clinic(p_slug text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name, 'doctor_name', c.doctor_name, 'council', c.council, 'specialty', c.specialty,
    'bio', c.bio, 'logo_path', c.logo_path, 'photo_path', c.photo_path, 'color_primary', c.color_primary, 'color_accent', c.color_accent,
    'whatsapp', c.whatsapp, 'instagram', c.instagram, 'pay_mode', c.pay_mode, 'pix_key', c.pix_key, 'pix_holder', c.pix_holder,
    'pay_instructions', c.pay_instructions, 'first_due_hours', c.first_due_hours, 'second_due_min', c.second_due_min,
    'auto_cancel', c.auto_cancel, 'auto_cancel_min', c.auto_cancel_min, 'open', _clinic_open(c),
    'types', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'description', t.description, 'duration_min', t.duration_min, 'price', t.price) order by t.sort, t.name)
       from consult_types t where t.clinic_id = c.id and t.active), '[]'::jsonb))
  from clinics c where c.slug = lower(trim(p_slug))
$$;
grant execute on function public.public_clinic(text) to anon, authenticated;

create or replace function public.public_slots(p_slug text, p_type uuid, p_from date, p_days int default 7)
returns table (starts_at timestamptz) language plpgsql stable security definer set search_path = public as $$
declare c clinics; t consult_types; d date; av record; s timestamptz; e timestamptz; lim timestamptz;
begin
  select * into c from clinics where slug = lower(trim(p_slug));
  if not found or not _clinic_open(c) then return; end if;
  select * into t from consult_types where id = p_type and clinic_id = c.id and active;
  if not found then return; end if;
  lim := now() + make_interval(hours => c.min_notice_hours);
  for i in 0 .. least(greatest(p_days,1), 31) - 1 loop
    d := p_from + i;
    continue when d > (now() at time zone 'America/Sao_Paulo')::date + c.max_days_ahead;
    for av in select * from availability where clinic_id = c.id and weekday = extract(dow from d) order by start_time loop
      s := (d + av.start_time) at time zone 'America/Sao_Paulo';
      e := (d + av.end_time) at time zone 'America/Sao_Paulo';
      while s + make_interval(mins => t.duration_min) <= e loop
        if s >= lim
           and not exists (select 1 from appointments a where a.clinic_id = c.id and a.status not in ('cancelado') and a.starts_at < s + make_interval(mins => t.duration_min) and a.ends_at > s)
           and not exists (select 1 from blocks b where b.clinic_id = c.id and b.starts_at < s + make_interval(mins => t.duration_min) and b.ends_at > s) then
          starts_at := s; return next;
        end if;
        s := s + make_interval(mins => t.duration_min);
      end loop;
    end loop;
  end loop;
end $$;
grant execute on function public.public_slots(text, uuid, date, int) to anon, authenticated;

-- paciente cria/atualiza a ficha dele no consultório (cadastro obrigatório antes de agendar)
create or replace function public.save_my_patient(p_slug text, p_name text, p_cpf text, p_birth date, p_phone text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c clinics; pid uuid; em text := lower(coalesce(auth.jwt()->>'email',''));
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = 'P0001'; end if;
  select * into c from clinics where slug = lower(trim(p_slug));
  if not found then raise exception 'Consultório não encontrado.' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_name,''))) < 5 or position(' ' in trim(p_name)) = 0 then raise exception 'Informe o nome completo.' using errcode = 'P0001'; end if;
  if length(regexp_replace(coalesce(p_cpf,''),'\D','','g')) <> 11 then raise exception 'CPF inválido.' using errcode = 'P0001'; end if;
  if p_birth is null or p_birth > current_date then raise exception 'Data de nascimento inválida.' using errcode = 'P0001'; end if;
  if length(regexp_replace(coalesce(p_phone,''),'\D','','g')) < 10 then raise exception 'Informe o celular com WhatsApp e DDD.' using errcode = 'P0001'; end if;
  insert into patients(clinic_id, user_id, name, cpf, birth_date, email, phone)
  values (c.id, auth.uid(), trim(p_name), regexp_replace(p_cpf,'\D','','g'), p_birth, em, regexp_replace(p_phone,'\D','','g'))
  on conflict (clinic_id, user_id) do update set name = excluded.name, cpf = excluded.cpf, birth_date = excluded.birth_date, email = excluded.email, phone = excluded.phone
  returning id into pid;
  return pid;
end $$;
grant execute on function public.save_my_patient(text, text, text, date, text) to authenticated;

create or replace function public.book_online(p_slug text, p_type uuid, p_start timestamptz, p_reason text, p_consent boolean, p_terms boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c clinics; t consult_types; p patients; aid uuid;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta para agendar.' using errcode = 'P0001'; end if;
  select * into c from clinics where slug = lower(trim(p_slug));
  if not found or not _clinic_open(c) then raise exception 'A agenda deste consultório está indisponível no momento.' using errcode = 'P0001'; end if;
  if exists (select 1 from clinic_members where clinic_id = c.id and user_id = auth.uid()) then raise exception 'A equipe marca consultas pelo painel do consultório.' using errcode = 'P0001'; end if;
  select * into t from consult_types where id = p_type and clinic_id = c.id and active;
  if not found then raise exception 'Tipo de consulta indisponível.' using errcode = 'P0001'; end if;
  if not coalesce(p_consent,false) then raise exception 'É preciso aceitar o termo de consentimento da teleconsulta.' using errcode = 'P0001'; end if;
  if c.pay_mode <> 'nenhum' and t.price > 0 and not coalesce(p_terms,false) then raise exception 'É preciso aceitar as condições de pagamento.' using errcode = 'P0001'; end if;
  select * into p from patients where clinic_id = c.id and user_id = auth.uid();
  if not found or p.cpf is null or p.birth_date is null or p.phone is null then raise exception 'Complete seu cadastro (nome, CPF, nascimento e WhatsApp) para liberar a agenda.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext(c.id::text));
  if not exists (select 1 from public_slots(p_slug, p_type, (p_start at time zone 'America/Sao_Paulo')::date, 1) s where s.starts_at = p_start) then
    raise exception 'Esse horário acabou de ser ocupado ou não está mais disponível. Escolha outro.' using errcode = 'P0001';
  end if;
  if (select count(*) from appointments where patient_id = p.id and starts_at > now() and status not in ('cancelado','faltou','finalizada')) >= 3 then
    raise exception 'Você já tem 3 consultas futuras neste consultório. Cancele uma para marcar outra.' using errcode = 'P0001';
  end if;
  insert into appointments(clinic_id, patient_id, consult_type_id, type_name, starts_at, ends_at, status, fee, pay_mode, reason, consent_at, terms_at)
  values (c.id, p.id, t.id, t.name, p_start, p_start + make_interval(mins => t.duration_min),
          case when c.pay_mode = 'nenhum' or t.price = 0 then 'confirmado' else 'aguardando_pagamento' end,
          t.price, case when t.price = 0 then 'nenhum' else c.pay_mode end, nullif(trim(p_reason),''), now(), case when p_terms then now() end)
  returning id into aid;
  return jsonb_build_object('appointment_id', aid);
end $$;
grant execute on function public.book_online(text, uuid, timestamptz, text, boolean, boolean) to authenticated;

-- paciente: sala de espera, cancelar, avaliar
create or replace function public.patient_action(p_appt uuid, p_action text, p_reason text default null) returns void language plpgsql security definer set search_path = public as $$
declare a appointments; c clinics;
begin
  select * into a from appointments where id = p_appt and patient_id in (select my_patient_ids());
  if not found then raise exception 'Consulta não encontrada.' using errcode = 'P0001'; end if;
  if p_action = 'esperar' then
    if a.status not in ('confirmado','aguardando_pagamento','em_atendimento') or now() < a.starts_at - interval '30 minutes' or now() > a.ends_at + interval '30 minutes' then
      raise exception 'A sala de espera abre 30 minutos antes da consulta.' using errcode = 'P0001'; end if;
    if a.status = 'aguardando_pagamento' then raise exception 'O pagamento desta consulta ainda não foi confirmado pelo consultório.' using errcode = 'P0001'; end if;
    update appointments set waiting_since = coalesce(waiting_since, now()) where id = a.id;
  elsif p_action = 'cancelar' then
    if a.status not in ('aguardando_pagamento','confirmado') or a.starts_at < now() + interval '2 hours' then
      raise exception 'Só dá para cancelar pela área do paciente até 2 horas antes. Fale com o consultório.' using errcode = 'P0001'; end if;
    update appointments set status = 'cancelado', cancelled_at = now(), cancel_reason = coalesce(nullif(trim(p_reason),''), 'Cancelada pelo paciente') where id = a.id;
  else raise exception 'Ação inválida.' using errcode = 'P0001'; end if;
end $$;
grant execute on function public.patient_action(uuid, text, text) to authenticated;

create or replace function public.send_feedback(p_appt uuid, p_rating int, p_ease int, p_suggestion text) returns void language plpgsql security definer set search_path = public as $$
declare a appointments;
begin
  select * into a from appointments where id = p_appt and patient_id in (select my_patient_ids()) and status = 'finalizada';
  if not found then raise exception 'Avaliação disponível só depois da consulta finalizada.' using errcode = 'P0001'; end if;
  insert into feedback(appointment_id, clinic_id, rating, ease, suggestion) values (a.id, a.clinic_id, p_rating, p_ease, nullif(trim(p_suggestion),''))
  on conflict (appointment_id) do nothing;
  insert into notifications(clinic_id, kind, text, link) values (a.clinic_id, 'pesquisa', 'Nova pesquisa de atendimento: nota ' || p_rating || '/5', '#/avaliacoes');
end $$;
grant execute on function public.send_feedback(uuid, int, int, text) to authenticated;

-- ---------- rotinas automáticas ----------
create or replace function public.auto_jobs() returns void language plpgsql security definer set search_path = public as $$
begin
  update appointments a set status = 'cancelado', cancelled_at = now(), auto_cancelled = true,
         cancel_reason = 'Cancelada automaticamente: pagamento não enviado até ' || c.auto_cancel_min || ' min antes'
    from clinics c
   where c.id = a.clinic_id and c.auto_cancel and a.pay_mode <> 'nenhum' and a.fee > 0
     and a.status in ('aguardando_pagamento','confirmado')
     and a.starts_at <= now() + make_interval(mins => c.auto_cancel_min) and a.starts_at > now() - interval '3 hours'
     and coalesce((select sum(r.amount) from receipts r where r.appointment_id = a.id and r.status <> 'recusado'), 0) < a.fee;
  update appointments set status = 'finalizada', finished_at = now() where status = 'em_atendimento' and ends_at < now() - interval '3 hours';
end $$;
revoke all on function public.auto_jobs() from public, anon, authenticated;
select cron.schedule('medconecta_auto_jobs', '* * * * *', 'select public.auto_jobs()');

-- ---------- arquivos ----------
insert into storage.buckets (id, name, public) values ('arquivos', 'arquivos', false), ('marcas', 'marcas', true) on conflict do nothing;
create policy arq_staff on storage.objects for all to authenticated
  using (bucket_id = 'arquivos' and ((storage.foldername(name))[1] in (select my_clinic_ids()::text) or is_master()))
  with check (bucket_id = 'arquivos' and (storage.foldername(name))[1] in (select my_clinic_ids()::text));
create policy arq_pat_r on storage.objects for select to authenticated
  using (bucket_id = 'arquivos' and (storage.foldername(name))[2] in (select my_patient_ids()::text));
create policy arq_pat_i on storage.objects for insert to authenticated
  with check (bucket_id = 'arquivos' and (storage.foldername(name))[2] in (select my_patient_ids()::text)
    and (storage.foldername(name))[1] = (select p.clinic_id::text from public.patients p where p.id::text = (storage.foldername(name))[2] and p.user_id = auth.uid()));
create policy marcas_w on storage.objects for all to authenticated
  using (bucket_id = 'marcas' and (storage.foldername(name))[1] in (select my_clinic_ids()::text))
  with check (bucket_id = 'marcas' and (storage.foldername(name))[1] in (select my_clinic_ids()::text));
