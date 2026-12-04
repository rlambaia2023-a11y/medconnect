-- ConsultaOn · cobrança automática da assinatura dos consultórios pelo Asaas (PIX, boleto ou cartão).
-- Fluxo: o médico escolhe o plano em "Meu plano" → função "cobranca" cria cliente + assinatura no Asaas →
-- webhook do Asaas avisa o pagamento → billing_apply_paid() ativa o consultório e estende "pago até".
-- Rotina diária: avisa quando vence e suspende após 5 dias de atraso (carência).

create table if not exists public.billing_plans (
  id text primary key check (id ~ '^[a-z0-9_]{2,20}$'),
  name text not null,
  cycle text not null check (cycle in ('MONTHLY','YEARLY')),
  months int not null check (months between 1 and 24),
  price numeric(10,2) not null check (price > 0),
  note text,
  active boolean not null default true,
  sort int not null default 0
);
insert into public.billing_plans (id, name, cycle, months, price, note, sort) values
  ('mensal', 'Mensal', 'MONTHLY', 1, 99.00, null, 1),
  ('anual', 'Anual', 'YEARLY', 12, 990.00, '2 meses grátis', 2)
on conflict (id) do nothing;
alter table public.billing_plans enable row level security;
drop policy if exists bp_read on public.billing_plans;
create policy bp_read on public.billing_plans for select to authenticated using (true);
drop policy if exists bp_master on public.billing_plans;
create policy bp_master on public.billing_plans for all using (is_master()) with check (is_master());

-- dados de cobrança do consultório (só a função "cobranca", com a chave de serviço, escreve aqui)
create table if not exists public.clinic_billing (
  clinic_id uuid primary key references public.clinics(id) on delete cascade,
  plan_id text references public.billing_plans(id),
  doc text,                                  -- CPF/CNPJ de quem paga
  payer_name text, payer_email text,
  asaas_customer_id text,
  asaas_subscription_id text,
  status text not null default 'sem_assinatura' check (status in ('sem_assinatura','ativa','cancelada')),
  next_due date,
  updated_at timestamptz not null default now()
);
alter table public.clinic_billing enable row level security;
drop policy if exists cb_read on public.clinic_billing;
create policy cb_read on public.clinic_billing for select using (clinic_id in (select my_clinic_ids()) or is_master());

create table if not exists public.billing_payments (
  id text primary key,                       -- id do pagamento no Asaas (pay_...)
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  subscription_id text,
  plan_id text references public.billing_plans(id),
  value numeric(10,2), net_value numeric(10,2),
  billing_type text,
  status text not null,
  due_date date not null,
  paid_at timestamptz,
  invoice_url text, bank_slip_url text,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists billing_payments_clinic on public.billing_payments (clinic_id, due_date desc);
alter table public.billing_payments enable row level security;
drop policy if exists bpay_read on public.billing_payments;
create policy bpay_read on public.billing_payments for select using (clinic_id in (select my_clinic_ids()) or is_master());

-- eventos de webhook já processados (o Asaas pode reenviar o mesmo evento)
create table if not exists public.billing_events (
  id text primary key,
  event text not null,
  payment_id text,
  received_at timestamptz not null default now()
);
alter table public.billing_events enable row level security;

-- Aplica um pagamento confirmado. Idempotente: "pago até" nunca volta para trás.
-- Retorna o novo "pago até" quando mudou (para avisar no sino), senão null.
create or replace function public.billing_apply_paid(p_payment text) returns date
language plpgsql security definer set search_path = public as $$
declare p billing_payments; m int; novo date; antigo date;
begin
  select * into p from billing_payments where id = p_payment;
  if not found then return null; end if;
  select coalesce((select months from billing_plans where id = p.plan_id), 1) into m;
  select paid_until into antigo from clinics where id = p.clinic_id;
  novo := greatest(coalesce(antigo, date '1900-01-01'), (p.due_date + make_interval(months => m))::date);
  update clinics set plan_status = 'ativo', paid_until = novo where id = p.clinic_id;
  if antigo is not distinct from novo then return null; end if;
  return novo;
end $$;
revoke all on function public.billing_apply_paid(text) from public, anon, authenticated;

-- Rotina diária (08:00 de Brasília): avisa no vencimento e suspende após 5 dias sem pagamento.
create or replace function public.billing_daily() returns void
language plpgsql security definer set search_path = public as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  insert into notifications (clinic_id, kind, text, link)
  select id, 'plano', 'A mensalidade do ConsultaOn venceu. Você tem 5 dias para pagar antes de a sua página sair do ar.', '#/plano'
  from clinics where plan_status = 'ativo' and paid_until = hoje - 1;

  with s as (
    update clinics set plan_status = 'suspenso'
    where plan_status = 'ativo' and paid_until is not null and paid_until < hoje - 5
    returning id)
  insert into notifications (clinic_id, kind, text, link)
  select id, 'plano', 'Sua página de agendamento saiu do ar: a mensalidade do ConsultaOn está em atraso. Pague em Meu plano e ela volta na hora.', '#/plano' from s;

  insert into notifications (clinic_id, kind, text, link)
  select c.id, 'plano', 'Seu teste grátis termina em 3 dias. Escolha um plano em Meu plano para não sair do ar.', '#/plano'
  from clinics c left join clinic_billing b on b.clinic_id = c.id
  where c.plan_status = 'teste' and (c.trial_until at time zone 'America/Sao_Paulo')::date = hoje + 3
    and coalesce(b.status, 'sem_assinatura') <> 'ativa';
end $$;
revoke all on function public.billing_daily() from public, anon, authenticated;
select cron.unschedule('consultaon_billing_daily') where exists (select 1 from cron.job where jobname = 'consultaon_billing_daily');
select cron.schedule('consultaon_billing_daily', '0 11 * * *', 'select public.billing_daily()');
