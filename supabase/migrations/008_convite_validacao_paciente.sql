-- ver projeto: patients.validated_at, tabela patient_invites, save_my_patient marca validado (aplicada via MCP)
alter table public.patients add column if not exists validated_at timestamptz;
update public.patients set validated_at = created_at where user_id is not null and validated_at is null;
create table if not exists public.patient_invites (
  token uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_by uuid, email_sent boolean not null default false,
  expires_at timestamptz not null default now() + interval '7 days', used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.patient_invites enable row level security;
create policy staff_read on public.patient_invites for select using (clinic_id in (select my_clinic_ids()) or is_master());
