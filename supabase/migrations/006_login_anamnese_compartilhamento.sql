-- PsiCuidar · login completo (códigos por e-mail, biometria), anamnese e compartilhamento de pacientes aprovado pela administração.
-- As regras de acesso das tabelas clínicas NÃO mudam: o que é compartilhado sai só por função própria, em leitura, conferindo a aprovação a cada abertura.

-- ---------- anamnese (no prontuário, mesma regra de sigilo) ----------
alter table public.patient_records add column if not exists anamnesis jsonb not null default '{}'::jsonb;
alter table public.patient_records add constraint anamnesis_objeto check (jsonb_typeof(anamnesis) = 'object' and length(anamnesis::text) <= 200000);

-- ---------- códigos de 6 números: só o resumo (hash) fica no banco ----------
create table public.auth_codes (
  email text not null, purpose text not null check (purpose in ('senha','confirmacao')),
  code_hash text not null, expires_at timestamptz not null, attempts int not null default 0, sent_at timestamptz not null default now(),
  primary key (email, purpose)
);
create table public.auth_code_envios (at timestamptz not null default now(), email text not null, ip_hash text not null);
create index on public.auth_code_envios (at);
alter table public.auth_codes enable row level security;
alter table public.auth_code_envios enable row level security;
revoke all on public.auth_codes, public.auth_code_envios from public, anon, authenticated;

-- grava um código novo se não passou do limite: 1 por minuto e 5 por hora por e-mail, 15 por hora por origem
create or replace function public.codigo_emitir(p_email text, p_purpose text, p_hash text, p_ip text) returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('codigo:' || lower(p_email)));
  delete from auth_code_envios where at < now() - interval '1 day';
  if exists (select 1 from auth_codes where email = lower(p_email) and purpose = p_purpose and sent_at > now() - interval '55 seconds')
     or (select count(*) from auth_code_envios where email = lower(p_email) and at > now() - interval '1 hour') >= 5
     or (select count(*) from auth_code_envios where ip_hash = p_ip and at > now() - interval '1 hour') >= 15 then return false; end if;
  insert into auth_code_envios(email, ip_hash) values (lower(p_email), p_ip);
  insert into auth_codes(email, purpose, code_hash, expires_at) values (lower(p_email), p_purpose, p_hash, now() + interval '15 minutes')
  on conflict (email, purpose) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = now();
  return true;
end $$;
-- confere e queima o código; na 5ª tentativa errada ele deixa de valer
create or replace function public.codigo_usar(p_email text, p_purpose text, p_hash text) returns boolean language plpgsql security definer set search_path = public as $$
declare c auth_codes;
begin
  update auth_codes set attempts = attempts + 1 where email = lower(p_email) and purpose = p_purpose and expires_at > now() and attempts < 5 returning * into c;
  if not found or c.code_hash <> p_hash then return false; end if;
  delete from auth_codes where email = c.email and purpose = c.purpose;
  return true;
end $$;
-- depois de redefinir a senha, quem estava logado em outro aparelho precisa entrar de novo
create or replace function public.encerrar_sessoes(p_uid uuid) returns void language sql security definer set search_path = public, auth as
$$ delete from auth.sessions where user_id = p_uid $$;
-- ficha do paciente criada junto com a conta, antes do primeiro login; reaproveita as conferências de save_my_patient
create or replace function public.ficha_no_cadastro(p_uid uuid, p_email text, p_slug text, p_name text, p_cpf text, p_birth date, p_phone text, p_extra jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare pid uuid; antes text := current_setting('request.jwt.claims', true);
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'email', lower(p_email), 'role', 'authenticated')::text, true);
  pid := save_my_patient(p_slug, p_name, p_cpf, p_birth, p_phone, p_extra);
  perform set_config('request.jwt.claims', coalesce(antes, ''), true);
  return pid;
end $$;

-- ---------- Face ID / biometria: só a chave pública fica guardada ----------
create table public.user_passkeys (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  credential_id text unique not null, public_key text not null, counter bigint not null default 0, transports text[] not null default '{}',
  device text, created_at timestamptz not null default now(), last_used_at timestamptz
);
create index on public.user_passkeys (user_id);
create table public.passkey_challenges (
  id uuid primary key default gen_random_uuid(), challenge text not null, purpose text not null check (purpose in ('register','login')),
  user_id uuid references auth.users(id) on delete cascade, expires_at timestamptz not null default now() + interval '5 minutes'
);
create index on public.passkey_challenges (user_id);
alter table public.user_passkeys enable row level security;
alter table public.passkey_challenges enable row level security;
revoke all on public.user_passkeys, public.passkey_challenges from public, anon, authenticated;

-- ---------- compartilhamento de pacientes entre psicólogos ----------
-- Quem atende pede; só a administração aprova. patient_id vazio = todos os pacientes atendidos por quem pediu.
create table public.patient_shares (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  to_clinic uuid not null references public.clinics(id) on delete cascade check (to_clinic <> clinic_id),
  patient_id uuid references public.patients(id) on delete cascade,
  scope text not null default 'cadastro' check (scope in ('cadastro','prontuario')),
  reason text not null check (length(reason) between 5 and 300),
  consent boolean not null check (consent),
  status text not null default 'pendente' check (status in ('pendente','aprovado','recusado','encerrado')),
  requested_by uuid not null, created_at timestamptz not null default now(),
  decided_at timestamptz, ended_at timestamptz, last_open_at timestamptz
);
create index on public.patient_shares (clinic_id); create index on public.patient_shares (to_clinic); create index on public.patient_shares (patient_id);
create unique index on public.patient_shares (clinic_id, to_clinic, coalesce(patient_id, '00000000-0000-0000-0000-000000000000'::uuid)) where status in ('pendente','aprovado');
alter table public.patient_shares enable row level security;
revoke all on public.patient_shares from public, anon, authenticated;
grant select on public.patient_shares to authenticated;
create policy origem_le on public.patient_shares for select to authenticated using (clinic_id in (select my_psy_clinic_ids()));
create policy master_le on public.patient_shares for select to authenticated using (is_master());

create or replace function public.colegas() returns table (id uuid, doctor_name text, council text) language sql stable security definer set search_path = public as
$$ select c.id, c.doctor_name, c.council from clinics c where c.approval = 'aprovado' and c.plan_status = 'ativo' and exists (select 1 from my_psy_clinic_ids())
     and c.id not in (select my_psy_clinic_ids()) order by c.doctor_name $$;

create or replace function public.compartilhar_pedir(p_to uuid, p_patient uuid, p_scope text, p_reason text, p_consent boolean) returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid; sid uuid;
begin
  select m into cid from my_psy_clinic_ids() m limit 1;
  if cid is null then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  if p_patient is not null and not patient_in_clinic(p_patient, cid) then raise exception 'Paciente não encontrado.' using errcode = 'P0001'; end if;
  if not exists (select 1 from clinics where id = p_to and id <> cid and approval = 'aprovado' and plan_status = 'ativo') then raise exception 'Escolha um(a) psicólogo(a) ativo(a).' using errcode = 'P0001'; end if;
  if not coalesce(p_consent, false) then raise exception 'Confirme que você tem a autorização de quem é atendido.' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_reason,''))) < 5 then raise exception 'Escreva o motivo do compartilhamento.' using errcode = 'P0001'; end if;
  insert into patient_shares(clinic_id, to_clinic, patient_id, scope, reason, consent, requested_by)
  values (cid, p_to, p_patient, p_scope, left(trim(p_reason), 300), true, auth.uid()) returning id into sid;
  return sid;
exception when unique_violation then raise exception 'Já existe um pedido aberto ou aprovado igual a este.' using errcode = 'P0001';
end $$;

create or replace function public.compartilhar_decidir(p_id uuid, p_ok boolean) returns void language plpgsql security definer set search_path = public as $$
declare s patient_shares; a record;
begin
  if not is_master() then raise exception 'Só a administração aprova compartilhamentos.' using errcode = '42501'; end if;
  update patient_shares set status = case when p_ok then 'aprovado' else 'recusado' end, decided_at = now() where id = p_id and status = 'pendente' returning * into s;
  if not found then raise exception 'Este pedido já foi respondido.' using errcode = 'P0001'; end if;
  insert into notifications(clinic_id, kind, text, link) values (s.clinic_id, 'compartilhamento', 'Seu pedido de compartilhamento foi ' || case when p_ok then 'aprovado' else 'recusado' end, '#/compartilhados');
  if p_ok then insert into notifications(clinic_id, kind, text, link) values (s.to_clinic, 'compartilhamento', 'Um(a) colega compartilhou paciente(s) com você', '#/compartilhados'); end if;
  select * into a from _auditoria_ator(null);
  perform _auditoria_gravar(case when p_ok then 'compartilhamento_aprovado' else 'compartilhamento_recusado' end, a.usuario_id, a.email, a.papel, jsonb_build_object('clinic_id', s.clinic_id::text, 'acao', case when s.patient_id is null then 'todos' else 'individual' end));
end $$;

-- quem compartilhou, quem recebeu ou a administração podem encerrar a qualquer momento
create or replace function public.compartilhar_encerrar(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare s patient_shares; a record;
begin
  update patient_shares set status = 'encerrado', ended_at = now() where id = p_id and status in ('pendente','aprovado')
    and (is_master() or clinic_id in (select my_psy_clinic_ids()) or (status = 'aprovado' and to_clinic in (select my_psy_clinic_ids()))) returning * into s;
  if not found then raise exception 'Compartilhamento não encontrado.' using errcode = 'P0001'; end if;
  select * into a from _auditoria_ator(null);
  perform _auditoria_gravar('compartilhamento_encerrado', a.usuario_id, a.email, a.papel, jsonb_build_object('clinic_id', s.clinic_id::text));
end $$;

-- o que vale agora para quem chama: aprovado, com os dois consultórios ativos
create or replace function public._shares_validos(p_patient uuid) returns setof patient_shares language sql stable security definer set search_path = public as
$$ select s.* from patient_shares s join patients p on p.clinic_id = s.clinic_id and p.id = p_patient join clinics o on o.id = s.clinic_id join clinics d on d.id = s.to_clinic
   where s.status = 'aprovado' and (s.patient_id is null or s.patient_id = p.id) and s.to_clinic in (select my_psy_clinic_ids())
     and o.approval = 'aprovado' and o.plan_status = 'ativo' and d.plan_status = 'ativo' $$;

create or replace function public.compartilhados_comigo() returns table (patient_id uuid, name text, origem text, council text, scope text, share_id uuid, todos boolean) language sql stable security definer set search_path = public as
$$ select distinct on (p.id) p.id, coalesce(nullif(p.social_name,''), p.name), c.doctor_name, c.council, s.scope, s.id, s.patient_id is null
   from patient_shares s join patients p on p.clinic_id = s.clinic_id and (s.patient_id is null or s.patient_id = p.id) join clinics c on c.id = s.clinic_id join clinics d on d.id = s.to_clinic
   where s.status = 'aprovado' and s.to_clinic in (select my_psy_clinic_ids()) and c.approval = 'aprovado' and c.plan_status = 'ativo' and d.plan_status = 'ativo'
   order by p.id, (s.scope = 'prontuario') desc $$;

-- abre um paciente compartilhado, só leitura. Anotações restritas, arquivos, financeiro e diário nunca saem por aqui.
create or replace function public.compartilhado_abrir(p_patient uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare pr boolean; p patients; o clinics; r jsonb;
begin
  select bool_or(scope = 'prontuario') into pr from _shares_validos(p_patient);
  if pr is null then raise exception 'Você não tem acesso a este paciente.' using errcode = '42501'; end if;
  update patient_shares set last_open_at = now() where id in (select id from _shares_validos(p_patient));
  select * into p from patients where id = p_patient; select * into o from clinics where id = p.clinic_id;
  r := jsonb_build_object('scope', case when pr then 'prontuario' else 'cadastro' end, 'origem', o.doctor_name, 'council', o.council,
    'cadastro', jsonb_build_object('name', p.name, 'social_name', p.social_name, 'cpf', p.cpf, 'birth_date', p.birth_date, 'phone', p.phone, 'email', p.email, 'session_city', p.session_city,
      'emergency_name', p.emergency_name, 'emergency_phone', p.emergency_phone, 'guardian_name', p.guardian_name, 'guardian_phone', p.guardian_phone));
  if pr then
    r := r || jsonb_build_object(
      'prontuario', (select to_jsonb(x) - 'patient_id' - 'clinic_id' from patient_records x where x.patient_id = p.id),
      'evolucoes', coalesce((select jsonb_agg(jsonb_build_object('starts_at', a.starts_at, 'type_name', a.type_name, 'text', n.text) order by a.starts_at desc)
         from appointments a join consult_notes n on n.appointment_id = a.id where a.patient_id = p.id and trim(n.text) <> ''), '[]'::jsonb));
  end if;
  perform _auditoria_gravar('compartilhado_aberto', auth.uid(), lower(auth.jwt()->>'email'), 'psicologo', jsonb_build_object('clinic_id', p.clinic_id::text));
  return r;
end $$;

-- histórico da administração passa a incluir os compartilhamentos
create or replace function public.master_alteracoes() returns table (criado_em timestamptz, tipo text, quem text, campos text, alvo text) language plpgsql stable security definer set search_path = public as $$
begin
  if not is_master() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  return query select e.criado_em, e.tipo, e.email, e.detalhe->>'acao', coalesce(c.doctor_name, e.detalhe->>'motivo')
    from eventos_auditoria e left join clinics c on c.id::text = e.detalhe->>'clinic_id'
    where e.tipo in ('identidade_alterada','cadastro_editado','email_alterado','cadastro_excluido','psicologo_criado','senha_redefinida','cadastro_aprovado','cadastro_recusado',
      'compartilhamento_aprovado','compartilhamento_recusado','compartilhamento_encerrado')
    order by e.criado_em desc limit 100;
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
    and p.proname in ('codigo_emitir','codigo_usar','encerrar_sessoes','ficha_no_cadastro','colegas','compartilhar_pedir','compartilhar_decidir','compartilhar_encerrar','_shares_validos','compartilhados_comigo','compartilhado_abrir','master_alteracoes') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('codigo_emitir','codigo_usar','encerrar_sessoes','ficha_no_cadastro') then execute format('grant execute on function %s to service_role', f.sig);
    elsif f.proname <> '_shares_validos' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
grant all on public.auth_codes, public.auth_code_envios, public.user_passkeys, public.passkey_challenges, public.patient_shares to service_role;
