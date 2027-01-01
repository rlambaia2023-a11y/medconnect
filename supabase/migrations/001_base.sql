-- PsiCuidar · banco completo (projeto novo). Consultórios de psicologia, agenda, prontuário sigiloso, sala online.
-- Regra central: conteúdo clínico só é lido pelo(a) psicólogo(a) do consultório. O master administra contas, não lê prontuário.

create extension if not exists pg_cron;

create table public.platform_admins (email text primary key);
insert into public.platform_admins values ('mh.cuidarsaude@gmail.com');

create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9][a-z0-9-]{2,40}$'),
  name text not null,                      -- nome exibido (ex.: Consultório Dra. Ana Lima)
  doctor_name text not null,
  council text,                            -- CRP, ex.: CRP 03/12345
  specialty text,                          -- abordagem e público
  approval text not null default 'pendente' check (approval in ('pendente','aprovado','recusado')),
  contract_text text not null default '',  -- contrato terapêutico (Res. CFP 9/2024, art. 7º)
  bio text,
  contract_reviewed_at timestamptz,
  logo_path text,
  photo_path text,
  color_primary text not null default '#2F3F8F' check (color_primary ~ '^#[0-9a-fA-F]{6}$'),
  color_accent text not null default '#7B68B5' check (color_accent ~ '^#[0-9a-fA-F]{6}$'),
  whatsapp text, email text, address text, instagram text,
  min_notice_hours int not null default 2 check (min_notice_hours between 0 and 168),
  max_days_ahead int not null default 45 check (max_days_ahead between 1 and 180),
  pay_mode text not null default 'nenhum' check (pay_mode in ('nenhum','integral','metade')),
  pix_key text, pix_holder text, pay_instructions text,
  first_due_hours int not null default 24 check (first_due_hours between 0 and 240),
  second_due_min int not null default 30 check (second_due_min between 0 and 1440),
  auto_cancel boolean not null default false,
  auto_cancel_min int not null default 20 check (auto_cancel_min between 5 and 1440),
  external_room_url text,                  -- plano B: sala própria (Meet/Zoom)
  plan_status text not null default 'ativo' check (plan_status in ('ativo','suspenso')),
  master_notes text,
  owner_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.clinic_members (
  clinic_id uuid references public.clinics(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  role text not null default 'psicologo' check (role in ('psicologo','secretaria')),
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
  duration_min int not null default 50 check (duration_min between 10 and 240),
  price numeric(12,2) not null default 0 check (price >= 0),
  active boolean not null default true,
  sort int not null default 0
);

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  name text not null, social_name text, cpf text, birth_date date, email text, phone text, notes text,
  guardian_name text, guardian_cpf text, guardian_phone text,        -- responsável legal (menores de 18)
  emergency_name text, emergency_phone text, session_city text,      -- meios para urgência (Res. CFP 9/2024, art. 4º)
  validated_at timestamptz,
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
  series_id uuid,                          -- sessões recorrentes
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
  kind text not null default 'documento' check (kind in ('declaracao','atestado','relatorio','relatorio_multi','laudo','parecer','encaminhamento','contrato','documento','arquivo_paciente')),
  file_path text not null,
  uploaded_by text not null default 'psicologo' check (uploaded_by in ('psicologo','paciente')),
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

-- ---------- prontuário psicológico (Res. CFP 1/2009) ----------
-- Só o(a) psicólogo(a) do consultório lê e escreve. Nem a secretaria nem o master.
create table public.patient_records (
  patient_id uuid primary key references public.patients(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  status text not null default 'em_acompanhamento' check (status in ('avaliacao_inicial','em_acompanhamento','pausa','encerrado','encaminhado')),
  demand text not null default '', goals text not null default '', background text not null default '',
  plan text not null default '', network text not null default '', closure text not null default '',
  updated_at timestamptz not null default now()
);
-- registro documental de acesso restrito: fica fora da cópia do prontuário
create table public.private_notes (
  patient_id uuid primary key references public.patients(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  text text not null default '', updated_at timestamptz not null default now()
);
create table public.psy_documents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  kind text not null check (kind in ('declaracao','atestado','relatorio','relatorio_multi','laudo','parecer','encaminhamento')),
  title text not null, body text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on public.psy_documents (patient_id, created_at desc);
-- diário de humor: o paciente escreve, o(a) psicólogo(a) lê
create table public.mood_entries (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  mood smallint not null check (mood between 1 and 5), note text check (length(note) <= 2000),
  created_at timestamptz not null default now()
);
create index on public.mood_entries (patient_id, created_at desc);
-- aceite do contrato: guarda o texto exato que foi aceito
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  text text not null, accepted_by uuid not null, accepted_name text not null,
  accepted_at timestamptz not null default now()
);
create index on public.consents (patient_id, accepted_at desc);
create table public.patient_invites (
  token uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_by uuid, email_sent boolean not null default false,
  expires_at timestamptz not null default now() + interval '7 days', used_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- funções de acesso ----------
create or replace function public.is_master() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from platform_admins where email = lower(coalesce(auth.jwt()->>'email',''))) $$;
-- consultórios de quem chama, só se já aprovados: pendente/recusado não lê nem grava nada pela API
create or replace function public.my_clinic_ids() returns setof uuid language sql stable security definer set search_path = public as
$$ select m.clinic_id from clinic_members m join clinics c on c.id = m.clinic_id where m.user_id = auth.uid() and c.approval = 'aprovado' $$;
create or replace function public.my_psy_clinic_ids() returns setof uuid language sql stable security definer set search_path = public as
$$ select m.clinic_id from clinic_members m join clinics c on c.id = m.clinic_id where m.user_id = auth.uid() and m.role = 'psicologo' and c.approval = 'aprovado' $$;
create or replace function public.my_patient_ids() returns setof uuid language sql stable security definer set search_path = public as
$$ select id from patients where user_id = auth.uid() $$;
-- o paciente pertence mesmo a esse consultório?
create or replace function public.patient_in_clinic(p_patient uuid, p_clinic uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from patients where id = p_patient and clinic_id = p_clinic) $$;
create or replace function public.appt_in_clinic(p_appt uuid, p_clinic uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from appointments where id = p_appt and clinic_id = p_clinic) $$;

do $$ declare t text; begin
  foreach t in array array['platform_admins','clinics','clinic_members','availability','blocks','consult_types','patients','appointments','receipts','consult_notes','documents','feedback','notifications','patient_records','private_notes','psy_documents','mood_entries','consents','patient_invites'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  foreach t in array array['availability','blocks','consult_types','patients','notifications'] loop
    execute format('create policy staff_all on public.%I for all to authenticated using (clinic_id in (select my_clinic_ids())) with check (clinic_id in (select my_clinic_ids()))', t);
  end loop;
  foreach t in array array['appointments','receipts'] loop
    execute format('create policy staff_all on public.%I for all to authenticated using (clinic_id in (select my_clinic_ids())) with check (clinic_id in (select my_clinic_ids()) and patient_in_clinic(patient_id, clinic_id))', t);
  end loop;
  -- conteúdo clínico: só psicólogo(a)
  foreach t in array array['patient_records','private_notes','psy_documents','documents'] loop
    execute format('create policy psi_all on public.%I for all to authenticated using (clinic_id in (select my_psy_clinic_ids())) with check (clinic_id in (select my_psy_clinic_ids()) and patient_in_clinic(patient_id, clinic_id))', t);
  end loop;
  foreach t in array array['mood_entries','consents'] loop
    execute format('create policy psi_read on public.%I for select to authenticated using (clinic_id in (select my_psy_clinic_ids()))', t);
  end loop;
end $$;
create policy psi_all on public.consult_notes for all to authenticated using (clinic_id in (select my_psy_clinic_ids())) with check (clinic_id in (select my_psy_clinic_ids()) and appt_in_clinic(appointment_id, clinic_id));
create policy staff_read on public.feedback for select to authenticated using (clinic_id in (select my_clinic_ids()));
create policy staff_read on public.patient_invites for select to authenticated using (clinic_id in (select my_clinic_ids()));

create policy pa_self on public.platform_admins for select to authenticated using (is_master());
-- a própria linha do consultório continua legível enquanto pendente (é dela que sai o aviso de "aguardando aprovação")
create policy staff_read on public.clinics for select to authenticated using (is_master() or owner_id = auth.uid() or id in (select my_clinic_ids())
  or id in (select clinic_id from patients where user_id = auth.uid()));
create policy staff_upd on public.clinics for update to authenticated using (id in (select my_clinic_ids()) or is_master()) with check (id in (select my_clinic_ids()) or is_master());
create policy members_read on public.clinic_members for select to authenticated using (user_id = auth.uid() or clinic_id in (select my_clinic_ids()) or is_master());

create or replace function public._guard_plan() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not is_master() and auth.uid() is not null and (new.plan_status is distinct from old.plan_status or new.approval is distinct from old.approval
     or new.master_notes is distinct from old.master_notes or new.owner_id is distinct from old.owner_id or new.council is distinct from old.council) then
    raise exception 'Essa informação só a administração do PsiCuidar altera.' using errcode = 'P0001';
  end if;
  new.slug := lower(new.slug);
  return new;
end $$;
create trigger clinics_guard before update on public.clinics for each row execute function public._guard_plan();

-- paciente: lê os próprios dados e sessões; prontuário ele pede ao(à) psicólogo(a), que gera a cópia
create policy pat_self on public.patients for select to authenticated using (user_id = auth.uid());
create policy pat_self_upd on public.patients for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy pat_appts on public.appointments for select to authenticated using (patient_id in (select my_patient_ids()));
create policy pat_types on public.consult_types for select to authenticated using (clinic_id in (select clinic_id from patients where user_id = auth.uid()));
create policy pat_receipts_r on public.receipts for select to authenticated using (patient_id in (select my_patient_ids()));
create policy pat_receipts_i on public.receipts for insert to authenticated with check (patient_id in (select my_patient_ids())
  and status = 'enviado' and reviewed_at is null and sent_by = 'paciente'
  and exists (select 1 from appointments a where a.id = appointment_id and a.patient_id = receipts.patient_id and a.clinic_id = receipts.clinic_id)
  and split_part(file_path,'/',1) = clinic_id::text and split_part(file_path,'/',2) = patient_id::text);
create policy pat_docs_r on public.documents for select to authenticated using (patient_id in (select my_patient_ids()));
create policy pat_docs_i on public.documents for insert to authenticated with check (patient_id in (select my_patient_ids()) and uploaded_by = 'paciente' and kind = 'arquivo_paciente'
  and patient_in_clinic(patient_id, clinic_id)
  and split_part(file_path,'/',1) = clinic_id::text and split_part(file_path,'/',2) = patient_id::text);
create policy pat_docs_d on public.documents for delete to authenticated using (patient_id in (select my_patient_ids()) and uploaded_by = 'paciente');
create policy pat_fb_r on public.feedback for select to authenticated using (appointment_id in (select id from appointments where patient_id in (select my_patient_ids())));
create policy pat_mood_r on public.mood_entries for select to authenticated using (patient_id in (select my_patient_ids()));
create policy pat_mood_i on public.mood_entries for insert to authenticated with check (patient_id in (select my_patient_ids()) and patient_in_clinic(patient_id, clinic_id));
create policy pat_mood_d on public.mood_entries for delete to authenticated using (patient_id in (select my_patient_ids()));
create policy pat_consents_r on public.consents for select to authenticated using (patient_id in (select my_patient_ids()));

create or replace function public._guard_patient() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and current_setting('psicuidar.cadastro', true) is distinct from '1' and not (old.clinic_id in (select my_clinic_ids())) then
    if new.clinic_id is distinct from old.clinic_id or new.user_id is distinct from old.user_id or new.cpf is distinct from old.cpf
       or new.email is distinct from old.email or new.notes is distinct from old.notes or new.birth_date is distinct from old.birth_date
       or new.guardian_name is distinct from old.guardian_name or new.guardian_cpf is distinct from old.guardian_cpf or new.validated_at is distinct from old.validated_at then
      raise exception 'Para alterar CPF, e-mail, nascimento ou responsável, fale com o consultório.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger patients_guard before update on public.patients for each row execute function public._guard_patient();

-- contrato com o nome e o CRP do consultório preenchidos
create or replace function public.contract_of(p_clinic uuid) returns text language sql stable security definer set search_path = public as
$$ select replace(replace(contract_text, '{{psicologo}}', doctor_name), '{{crp}}', coalesce(council,'')) from clinics where id = p_clinic $$;
create or replace function public.contract_ok(p_patient uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from consents x join patients p on p.id = x.patient_id where x.patient_id = p_patient and x.text = contract_of(p.clinic_id)
     and (p.user_id = auth.uid() or p.clinic_id in (select my_clinic_ids()))) $$;
create or replace function public._accept(p patients) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from consents where patient_id = p.id and text = contract_of(p.clinic_id)) then
    insert into consents(clinic_id, patient_id, text, accepted_by, accepted_name)
    values (p.clinic_id, p.id, contract_of(p.clinic_id), auth.uid(), case when p.birth_date > current_date - interval '18 years' then p.guardian_name || ' (responsável legal)' else p.name end);
  end if;
end $$;
create or replace function public.accept_contract(p_patient uuid) returns void language plpgsql security definer set search_path = public as $$
declare p patients;
begin
  select * into p from patients where id = p_patient and user_id = auth.uid();
  if not found then raise exception 'Cadastro não encontrado.' using errcode = 'P0001'; end if;
  if p.birth_date > current_date - interval '18 years' and coalesce(p.guardian_name,'') = '' then
    raise exception 'Para menores de 18 anos, o consultório precisa cadastrar o responsável legal antes.' using errcode = 'P0001'; end if;
  perform _accept(p);
end $$;
-- contagem para o painel master: números, nunca nomes
create or replace function public.master_counts() returns table (clinic_id uuid, total bigint, done bigint) language plpgsql stable security definer set search_path = public as $$
begin
  if not is_master() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  return query select a.clinic_id, count(*), count(*) filter (where a.status = 'finalizada') from appointments a group by a.clinic_id;
end $$;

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
      pn || ' agendou ' || coalesce(new.type_name,'sessão') || ' para ' || to_char(new.starts_at at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI'), '#/consulta/' || new.id);
  elsif tg_op = 'UPDATE' and new.status = 'cancelado' and old.status <> 'cancelado' then
    insert into notifications(clinic_id, kind, text, link) values (new.clinic_id, 'cancelamento',
      'Sessão de ' || pn || ' (' || to_char(new.starts_at at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') || ') cancelada' ||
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
    select new.clinic_id, 'exame', p.name || ' enviou um arquivo: ' || new.title, '#/paciente/' || new.patient_id from patients p where p.id = new.patient_id;
  end if;
  return null;
end $$;
create trigger doc_notify after insert on public.documents for each row execute function public._doc_notify();

-- ---------- página pública ----------
create or replace function public._clinic_open(c public.clinics) returns boolean language sql stable set search_path = public as
$$ select c.approval = 'aprovado' and c.plan_status = 'ativo' $$;

create or replace function public.public_clinic(p_slug text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name, 'doctor_name', c.doctor_name, 'council', c.council, 'specialty', c.specialty,
    'bio', c.bio, 'logo_path', c.logo_path, 'photo_path', c.photo_path, 'color_primary', c.color_primary, 'color_accent', c.color_accent,
    'whatsapp', c.whatsapp, 'instagram', c.instagram, 'pay_mode', c.pay_mode, 'pix_key', c.pix_key, 'pix_holder', c.pix_holder,
    'pay_instructions', c.pay_instructions, 'first_due_hours', c.first_due_hours, 'second_due_min', c.second_due_min,
    'contract', contract_of(c.id), 'auto_cancel', c.auto_cancel, 'auto_cancel_min', c.auto_cancel_min, 'open', _clinic_open(c),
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
create or replace function public.save_my_patient(p_slug text, p_name text, p_cpf text, p_birth date, p_phone text, p_extra jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare c clinics; pid uuid; em text := lower(coalesce(auth.jwt()->>'email','')); minor boolean;
  x_social text := nullif(trim(p_extra->>'social_name'),''); x_gn text := nullif(trim(p_extra->>'guardian_name'),'');
  x_gc text := nullif(regexp_replace(coalesce(p_extra->>'guardian_cpf',''),'\D','','g'),''); x_gp text := nullif(regexp_replace(coalesce(p_extra->>'guardian_phone',''),'\D','','g'),'');
  x_en text := nullif(trim(p_extra->>'emergency_name'),''); x_ep text := nullif(regexp_replace(coalesce(p_extra->>'emergency_phone',''),'\D','','g'),''); x_city text := nullif(trim(p_extra->>'session_city'),'');
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = 'P0001'; end if;
  select * into c from clinics where slug = lower(trim(p_slug));
  if not found or not _clinic_open(c) then raise exception 'Consultório não encontrado ou fora do ar.' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_name,''))) < 5 or position(' ' in trim(p_name)) = 0 then raise exception 'Informe o nome completo.' using errcode = 'P0001'; end if;
  if length(regexp_replace(coalesce(p_cpf,''),'\D','','g')) <> 11 then raise exception 'CPF inválido.' using errcode = 'P0001'; end if;
  if p_birth is null or p_birth > current_date then raise exception 'Data de nascimento inválida.' using errcode = 'P0001'; end if;
  if length(regexp_replace(coalesce(p_phone,''),'\D','','g')) < 10 then raise exception 'Informe o celular com WhatsApp e DDD.' using errcode = 'P0001'; end if;
  minor := p_birth > current_date - interval '18 years';
  if minor and (x_gn is null or length(coalesce(x_gc,'')) <> 11 or length(coalesce(x_gp,'')) < 10) then
    raise exception 'Para menores de 18 anos, informe nome, CPF e telefone do responsável legal.' using errcode = 'P0001'; end if;
  if x_en is null or length(coalesce(x_ep,'')) < 10 then raise exception 'Informe um contato de emergência com telefone.' using errcode = 'P0001'; end if;
  if x_city is null then raise exception 'Informe a cidade de onde você vai fazer as sessões.' using errcode = 'P0001'; end if;
  perform set_config('psicuidar.cadastro', '1', true);
  insert into patients(clinic_id, user_id, name, cpf, birth_date, email, phone, social_name, guardian_name, guardian_cpf, guardian_phone, emergency_name, emergency_phone, session_city, validated_at)
  values (c.id, auth.uid(), trim(p_name), regexp_replace(p_cpf,'\D','','g'), p_birth, em, regexp_replace(p_phone,'\D','','g'), x_social, x_gn, x_gc, x_gp, x_en, x_ep, x_city, now())
  on conflict (clinic_id, user_id) do update set name = excluded.name, cpf = excluded.cpf, birth_date = excluded.birth_date, email = excluded.email, phone = excluded.phone,
    social_name = excluded.social_name, guardian_name = excluded.guardian_name, guardian_cpf = excluded.guardian_cpf, guardian_phone = excluded.guardian_phone,
    emergency_name = excluded.emergency_name, emergency_phone = excluded.emergency_phone, session_city = excluded.session_city, validated_at = coalesce(patients.validated_at, now())
  returning id into pid;
  perform set_config('psicuidar.cadastro', '', true);
  return pid;
end $$;

create or replace function public.book_online(p_slug text, p_type uuid, p_start timestamptz, p_reason text, p_consent boolean, p_terms boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c clinics; t consult_types; p patients; aid uuid;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta para agendar.' using errcode = 'P0001'; end if;
  select * into c from clinics where slug = lower(trim(p_slug));
  if not found or not _clinic_open(c) then raise exception 'A agenda deste consultório está indisponível no momento.' using errcode = 'P0001'; end if;
  if exists (select 1 from clinic_members where clinic_id = c.id and user_id = auth.uid()) then raise exception 'A equipe marca sessões pelo painel do consultório.' using errcode = 'P0001'; end if;
  select * into t from consult_types where id = p_type and clinic_id = c.id and active;
  if not found then raise exception 'Tipo de sessão indisponível.' using errcode = 'P0001'; end if;
  if not coalesce(p_consent,false) then raise exception 'É preciso aceitar o contrato do atendimento online.' using errcode = 'P0001'; end if;
  if c.pay_mode <> 'nenhum' and t.price > 0 and not coalesce(p_terms,false) then raise exception 'É preciso aceitar as condições de pagamento.' using errcode = 'P0001'; end if;
  select * into p from patients where clinic_id = c.id and user_id = auth.uid();
  if not found or p.cpf is null or p.birth_date is null or p.phone is null or p.emergency_phone is null then raise exception 'Complete seu cadastro para liberar a agenda.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext(c.id::text));
  if not exists (select 1 from public_slots(p_slug, p_type, (p_start at time zone 'America/Sao_Paulo')::date, 1) s where s.starts_at = p_start) then
    raise exception 'Esse horário acabou de ser ocupado ou não está mais disponível. Escolha outro.' using errcode = 'P0001';
  end if;
  if (select count(*) from appointments where patient_id = p.id and booked_by_patient and starts_at > now() and status not in ('cancelado','faltou','finalizada')) >= 3 then
    raise exception 'Você já marcou 3 sessões futuras neste consultório. Cancele uma para marcar outra.' using errcode = 'P0001';
  end if;
  perform _accept(p);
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
  if not found then raise exception 'Sessão não encontrada.' using errcode = 'P0001'; end if;
  if p_action = 'esperar' then
    if a.status not in ('confirmado','aguardando_pagamento','em_atendimento') or now() < a.starts_at - interval '30 minutes' or now() > a.ends_at + interval '30 minutes' then
      raise exception 'A sala de espera abre 30 minutos antes da sessão.' using errcode = 'P0001'; end if;
    if a.status = 'aguardando_pagamento' then raise exception 'O pagamento desta sessão ainda não foi confirmado pelo consultório.' using errcode = 'P0001'; end if;
    if not contract_ok(a.patient_id) then raise exception 'Antes de entrar, leia e aceite o contrato do atendimento online na sua área.' using errcode = 'P0001'; end if;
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
  if not found then raise exception 'Avaliação disponível só depois da sessão finalizada.' using errcode = 'P0001'; end if;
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
select cron.schedule('psicuidar_auto_jobs', '* * * * *', 'select public.auto_jobs()');

-- ---------- arquivos ----------
insert into storage.buckets (id, name, public) values ('arquivos', 'arquivos', false), ('marcas', 'marcas', true) on conflict do nothing;
create policy arq_staff on storage.objects for all to authenticated
  using (bucket_id = 'arquivos' and (storage.foldername(objects.name))[1] in (select my_psy_clinic_ids()::text))
  with check (bucket_id = 'arquivos' and (storage.foldername(objects.name))[1] in (select my_psy_clinic_ids()::text));
create policy arq_pat_r on storage.objects for select to authenticated
  using (bucket_id = 'arquivos' and (storage.foldername(objects.name))[2] in (select my_patient_ids()::text));
create policy arq_pat_i on storage.objects for insert to authenticated
  with check (bucket_id = 'arquivos' and exists (select 1 from public.patients p where p.id::text = (storage.foldername(objects.name))[2]
                and p.user_id = auth.uid() and p.clinic_id::text = (storage.foldername(objects.name))[1]));
-- o paciente só apaga o que ele mesmo enviou
create policy arq_pat_d on storage.objects for delete to authenticated
  using (bucket_id = 'arquivos' and (storage.foldername(objects.name))[2] in (select my_patient_ids()::text) and (storage.foldername(objects.name))[3] = 'meus-arquivos');
create policy marcas_w on storage.objects for all to authenticated
  using (bucket_id = 'marcas' and (storage.foldername(name))[1] in (select my_clinic_ids()::text))
  with check (bucket_id = 'marcas' and (storage.foldername(name))[1] in (select my_clinic_ids()::text));

create or replace function public.user_id_by_email(p_email text) returns uuid language sql stable security definer set search_path = public, auth as
$$ select id from auth.users where lower(email) = lower(trim(p_email)) limit 1 $$;

-- ---------- quem pode chamar cada função ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('public_clinic','public_slots') then execute format('grant execute on function %s to anon, authenticated', f.sig);
    elsif f.proname in ('is_master','my_clinic_ids','my_psy_clinic_ids','my_patient_ids','patient_in_clinic','appt_in_clinic','contract_ok','accept_contract','master_counts','save_my_patient','book_online','patient_action','send_feedback') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
grant execute on function public.user_id_by_email(text) to service_role;
alter function public.deposit_required(public.appointments) set search_path = public;
