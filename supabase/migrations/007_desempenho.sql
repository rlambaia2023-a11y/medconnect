-- PsiCuidar · desempenho: índices nas ligações entre tabelas e regras de acesso que calculam "quem sou eu" uma vez por consulta, não por linha.
-- Não muda quem pode ver o quê.
do $$ declare r record; begin
  for r in select c.conrelid::regclass::text t, a.attname col from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])
  loop execute format('create index if not exists %I on public.%I (%I)', replace(r.t, 'public.', '') || '_' || r.col || '_idx', replace(r.t, 'public.', ''), r.col); end loop;
end $$;
alter table public.auth_code_envios add column if not exists id bigint generated always as identity primary key;

alter policy staff_read on public.clinics using ((select is_master()) or owner_id = (select auth.uid()) or id in (select my_clinic_ids()) or id in (select clinic_id from patients where user_id = (select auth.uid())));
alter policy staff_upd on public.clinics using (id in (select my_clinic_ids()) or (select is_master())) with check (id in (select my_clinic_ids()) or (select is_master()));
alter policy members_read on public.clinic_members using (user_id = (select auth.uid()) or clinic_id in (select my_clinic_ids()) or (select is_master()));
alter policy pat_types on public.consult_types using (clinic_id in (select clinic_id from patients where user_id = (select auth.uid())));
alter policy pat_self on public.patients using (user_id = (select auth.uid()));
alter policy pat_self_upd on public.patients using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy pa_self on public.platform_admins using ((select is_master()));
alter policy master_altera on public.platform_settings using ((select is_master())) with check ((select is_master()));
alter policy master_le on public.patient_shares using ((select is_master()));
