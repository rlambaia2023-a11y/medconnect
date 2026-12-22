-- ConsultaOn · aprovação do cadastro também no banco (22/12/2026).
-- Migração aditiva: cria funções e políticas restritivas novas, libera a leitura
-- pública dos planos ativos e troca o corpo de três funções existentes
-- (_clinic_open, google_status, google_settings) sem mudar assinatura nem dados.
-- Nada é apagado, nenhuma tabela/coluna é removida e nenhum registro é alterado.
-- Pode ser rodada de novo sem efeito colateral (drop policy if exists + create).
--
-- Regra igual à da tela (src/core.js, clinicApproval):
--   marca [consultaon:aprovacao=aprovado]  -> aprovado
--   marca [consultaon:aprovacao=pendente]  -> aguardando aprovação (travado)
--   marca [consultaon:aprovacao=recusado]  -> recusado/desativado (travado)
--   sem marca e plan_status = 'ativo'      -> aprovado (quem já paga não trava)
--   sem marca e criado antes da regra      -> aprovado (quem já estava não trava)
--   sem marca, novo e ainda não ativo      -> aguardando aprovação (travado)
--
-- O que a trava faz: a equipe de consultório pendente/recusado, mesmo chamando a
-- API direto com o próprio login, não lê nem escreve nos dados do consultório
-- (agenda, pacientes, consultas, documentos, arquivos, cobrança etc.) e a página
-- pública dele fica fechada para agendamento. Ela continua lendo o próprio
-- vínculo e a própria linha em clinics, que é o que a tela usa para mostrar a
-- mensagem de "aguardando aprovação". Master nunca é travado; paciente não é
-- afetado (a política só barra quem é equipe daquele consultório).

-- ---------- quem está aprovado ----------
create or replace function public.clinic_approved(c public.clinics) returns boolean
language sql stable set search_path = public as $$
  select case
    when coalesce(c.master_notes, '') ~ '\[consultaon:aprovacao=aprovado\]' then true
    when coalesce(c.master_notes, '') ~ '\[consultaon:aprovacao=(pendente|recusado)\]' then false
    when c.plan_status = 'ativo' then true
    when c.created_at < timestamptz '2026-12-22T11:53:00Z' then true
    else false
  end
$$;

create or replace function public.my_approved_clinic_ids() returns setof uuid
language sql stable security definer set search_path = public as
$$ select m.clinic_id from clinic_members m join clinics c on c.id = m.clinic_id
   where m.user_id = auth.uid() and clinic_approved(c) $$;

-- true somente quando quem chama é equipe daquele consultório e ele não está
-- aprovado (e quem chama não é o master). Paciente e master: sempre false.
create or replace function public._staff_clinic_blocked(p_clinic uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_clinic is not null
     and not is_master()
     and exists (select 1 from clinic_members m
                 where m.clinic_id = p_clinic and m.user_id = auth.uid())
     and not exists (select 1 from clinics c
                     where c.id = p_clinic and clinic_approved(c))
$$;

-- mesma trava para o caminho dos arquivos (storage: <clinic_id>/<patient_id>/...)
create or replace function public._staff_clinic_blocked_path(p_first text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when coalesce(p_first, '') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              then _staff_clinic_blocked(p_first::uuid)
              else false end
$$;

revoke all on function public.clinic_approved(public.clinics) from public, anon;
grant execute on function public.clinic_approved(public.clinics) to authenticated;
revoke all on function public.my_approved_clinic_ids() from public, anon;
grant execute on function public.my_approved_clinic_ids() to authenticated;
revoke all on function public._staff_clinic_blocked(uuid) from public, anon;
grant execute on function public._staff_clinic_blocked(uuid) to authenticated;
revoke all on function public._staff_clinic_blocked_path(text) from public, anon;
grant execute on function public._staff_clinic_blocked_path(text) to authenticated;

-- ---------- trava nas tabelas do consultório (políticas restritivas novas) ----------
-- Restritiva = soma com as políticas que já existem (AND), sem apagar nenhuma.
do $$ declare t text; begin
  foreach t in array array['availability','blocks','consult_types','patients','appointments',
                           'receipts','consult_notes','documents','feedback','notifications',
                           'patient_invites','clinic_billing','billing_payments'] loop
    execute format('drop policy if exists aprovacao_staff on public.%I', t);
    execute format('create policy aprovacao_staff on public.%I as restrictive to authenticated '
                   'using (not public._staff_clinic_blocked(clinic_id)) '
                   'with check (not public._staff_clinic_blocked(clinic_id))', t);
  end loop;
end $$;

-- no próprio consultório: ler continua liberado (mensagem de aguardando
-- aprovação na tela), alterar só depois de aprovado (ou sendo master)
drop policy if exists aprovacao_staff_upd on public.clinics;
create policy aprovacao_staff_upd on public.clinics as restrictive to authenticated
  for update
  using (not public._staff_clinic_blocked(id))
  with check (not public._staff_clinic_blocked(id));

-- arquivos do consultório (documentos/exames e marca): mesma trava
drop policy if exists aprovacao_staff on storage.objects;
create policy aprovacao_staff on storage.objects as restrictive to authenticated
  using (bucket_id not in ('arquivos', 'marcas')
         or not public._staff_clinic_blocked_path((storage.foldername(name))[1]))
  with check (bucket_id not in ('arquivos', 'marcas')
         or not public._staff_clinic_blocked_path((storage.foldername(name))[1]));

-- ---------- página pública fechada enquanto não aprova ----------
-- public_clinic (campo open), public_slots e book_online já passam por aqui.
create or replace function public._clinic_open(c public.clinics) returns boolean
language sql stable set search_path = public as
$$ select clinic_approved(c)
     and (c.plan_status = 'ativo'
          or (c.plan_status = 'teste' and coalesce(c.trial_until, now()) > now())) $$;

-- ---------- Google: só consultório aprovado mexe na conexão ----------
create or replace function public.google_status(p_clinic uuid)
returns table (connected boolean, google_email text, sync_calendar boolean, send_emails boolean, connected_at timestamptz, last_sync_at timestamptz, last_error text)
language sql stable security definer set search_path = public as $$
  select true, g.google_email, g.sync_calendar, g.send_emails, g.connected_at, g.last_sync_at, g.last_error
  from google_links g
  where g.clinic_id = p_clinic and (p_clinic in (select my_approved_clinic_ids()) or is_master())
$$;
revoke all on function public.google_status(uuid) from public, anon;
grant execute on function public.google_status(uuid) to authenticated;

create or replace function public.google_settings(p_clinic uuid, p_calendar boolean, p_emails boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (p_clinic in (select my_approved_clinic_ids()) or is_master()) then raise exception 'Sem permissão.'; end if;
  update google_links set sync_calendar = coalesce(p_calendar, sync_calendar), send_emails = coalesce(p_emails, send_emails) where clinic_id = p_clinic;
end $$;
revoke all on function public.google_settings(uuid, boolean, boolean) from public, anon;
grant execute on function public.google_settings(uuid, boolean, boolean) to authenticated;

-- ---------- preço na página pública ----------
-- Só os planos ativos (nome, valor, observação), que já são o preço de venda.
drop policy if exists bp_read_public on public.billing_plans;
create policy bp_read_public on public.billing_plans for select to anon using (active);
