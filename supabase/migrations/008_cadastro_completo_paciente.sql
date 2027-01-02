-- PsiCuidar · cadastro completo do paciente. As regras de acesso da tabela não mudam: só o consultório dele e o próprio paciente leem.
alter table public.patients
  add column if not exists gender text check (length(gender) <= 60), add column if not exists marital_status text check (length(marital_status) <= 40),
  add column if not exists occupation text check (length(occupation) <= 120), add column if not exists education text check (length(education) <= 60),
  add column if not exists cep text check (cep ~ '^[0-9]{8}$'), add column if not exists address text check (length(address) <= 200),
  add column if not exists district text check (length(district) <= 100), add column if not exists city text check (length(city) <= 100), add column if not exists uf text check (uf ~ '^[A-Z]{2}$'),
  add column if not exists referral text check (length(referral) <= 120), add column if not exists active boolean not null default true;

-- a administração vê quantos pacientes cada psicólogo tem: número, nunca nome
create or replace function public.master_pacientes() returns table (clinic_id uuid, total bigint) language plpgsql stable security definer set search_path = public as $$
begin
  if not is_master() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  return query select p.clinic_id, count(*) from patients p where p.active group by p.clinic_id;
end $$;
revoke all on function public.master_pacientes() from public, anon, authenticated;
grant execute on function public.master_pacientes() to authenticated;

create or replace function public.master_alteracoes() returns table (criado_em timestamptz, tipo text, quem text, campos text, alvo text) language plpgsql stable security definer set search_path = public as $$
begin
  if not is_master() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  return query select e.criado_em, e.tipo, e.email, e.detalhe->>'acao', coalesce(c.doctor_name, e.detalhe->>'motivo')
    from eventos_auditoria e left join clinics c on c.id::text = e.detalhe->>'clinic_id'
    where e.tipo in ('identidade_alterada','cadastro_editado','email_alterado','cadastro_excluido','psicologo_criado','senha_redefinida','cadastro_aprovado','cadastro_recusado',
      'compartilhamento_aprovado','compartilhamento_recusado','compartilhamento_encerrado','paciente_cadastrado')
    order by e.criado_em desc limit 100;
end $$;
