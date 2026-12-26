-- ConsultaOn · auditoria de acesso e uso (26/12/2026).
-- Migração ADITIVA e idempotente: pode ser rodada de novo sem efeito colateral
-- e completa sozinha uma tabela eventos_auditoria antiga/parcial, coluna a
-- coluna. Nada é apagado, nenhuma tabela/coluna existente é alterada e nenhum
-- registro existente é mexido. Aplicar no Supabase (SQL Editor), projeto
-- medconecta. Sem ela, o sistema continua igual: a tela "Auditoria e Uso"
-- avisa que a migração falta e nenhum evento é gravado (a gravação falha em
-- silêncio, nunca quebra login, agenda ou consulta).
--
-- O que registra (só metadado: quem, o quê, quando):
--   login_sucesso, login_falha (e-mail + motivo, NUNCA a senha), logout,
--   cadastro_criado / cadastro_aprovado / cadastro_recusado (com quem fez),
--   agenda_aberta, tela_visitada (telas principais da equipe),
--   consulta_marcada / consulta_cancelada (gatilho no banco: vale para
--   agendamento do paciente, da equipe e cancelamento automático),
--   link_compartilhado / link_gerado (link de agendamento do consultório).
-- NUNCA entra: senha, token, código, nome/telefone/CPF/e-mail de paciente,
-- motivo da consulta ou qualquer conteúdo clínico. Consulta marcada/cancelada
-- guarda só os IDs internos do consultório e da consulta e a origem
-- (paciente/consultório/automático). IP só como hash (md5), nunca o IP cru.
--
-- Quem lê: só o master, pela função auditoria_resumo (a tabela fica com RLS
-- ligado e sem política de leitura: nem o próprio médico lê o log pela API).
-- Retenção: eventos crus por ~180 dias; a limpeza é manual pelo botão na tela
-- do master (auditoria_limpar_antigos), sem rotina nova agendada.

-- ---------- tabela (autocurativa: completa o que faltar) ----------
create table if not exists public.eventos_auditoria (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  usuario_id uuid,
  email text,
  papel text,
  tipo text not null,
  detalhe jsonb not null default '{}'::jsonb,
  ip_hash text,
  dispositivo text,
  sessao_id text
);
alter table public.eventos_auditoria add column if not exists criado_em timestamptz not null default now();
alter table public.eventos_auditoria add column if not exists usuario_id uuid;
alter table public.eventos_auditoria add column if not exists email text;
alter table public.eventos_auditoria add column if not exists papel text;
alter table public.eventos_auditoria add column if not exists tipo text;
alter table public.eventos_auditoria add column if not exists detalhe jsonb not null default '{}'::jsonb;
alter table public.eventos_auditoria add column if not exists ip_hash text;
alter table public.eventos_auditoria add column if not exists dispositivo text;
alter table public.eventos_auditoria add column if not exists sessao_id text;
create index if not exists eventos_auditoria_criado_idx on public.eventos_auditoria (criado_em desc);
create index if not exists eventos_auditoria_tipo_idx on public.eventos_auditoria (tipo, criado_em desc);
create index if not exists eventos_auditoria_email_idx on public.eventos_auditoria (email, criado_em desc);

alter table public.eventos_auditoria enable row level security;
revoke all on table public.eventos_auditoria from public, anon, authenticated;
-- sem política de select/insert/update/delete: leitura e escrita só pelas
-- funções security definer abaixo.

-- ---------- ajudantes internos ----------
-- e-mail de quem chama (do token), nunca vindo do corpo do pedido
create or replace function public._auditoria_email_token() returns text
language sql stable set search_path = public as
$$ select nullif(lower(coalesce(auth.jwt()->>'email', '')), '') $$;

-- IP de origem só transformado (hash), nunca o IP cru
create or replace function public._auditoria_ip_hash() returns text
language plpgsql stable set search_path = public as $$
declare v text;
begin
  begin
    v := split_part(coalesce(current_setting('request.headers', true)::jsonb->>'x-forwarded-for', ''), ',', 1);
  exception when others then v := '';
  end;
  v := trim(coalesce(v, ''));
  if v = '' then return null; end if;
  return md5('consultaon-auditoria:' || v);
end $$;

-- detalhe limpo: só chaves conhecidas, só valor simples, texto cortado.
-- Senha/token/código/telefone/nome de paciente não têm como entrar.
create or replace function public._auditoria_detalhe_limpo(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  v_out jsonb := '{}'::jsonb;
  k text; v jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return v_out; end if;
  foreach k in array array['motivo','origem','tela','canal','clinic_id','consulta_id','status','acao'] loop
    v := p->k;
    if v is null then continue; end if;
    if jsonb_typeof(v) = 'string' then
      v_out := v_out || jsonb_build_object(k, left(v#>>'{}', 160));
    elsif jsonb_typeof(v) in ('number','boolean') then
      v_out := v_out || jsonb_build_object(k, v);
    end if;
  end loop;
  return v_out;
end $$;

-- quem está agindo, resolvido no banco (o cliente não declara o próprio papel).
-- Paciente nunca tem e-mail/id gravados: só o papel.
create or replace function public._auditoria_ator(p_clinic uuid default null)
returns table (usuario_id uuid, email text, papel text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text := public._auditoria_email_token();
  v_role text;
begin
  if v_uid is null then
    return query select null::uuid, null::text, 'anonimo'::text; return;
  end if;
  if exists (select 1 from public.platform_admins pa where pa.email = v_email) then
    return query select v_uid, v_email, 'master'::text; return;
  end if;
  select m.role into v_role from public.clinic_members m
   where m.user_id = v_uid and (p_clinic is null or m.clinic_id = p_clinic)
   order by (m.clinic_id = p_clinic) desc limit 1;
  if v_role is not null then
    return query select v_uid, v_email, v_role; return;
  end if;
  if exists (select 1 from public.patients pt where pt.user_id = v_uid) then
    return query select null::uuid, null::text, 'paciente'::text; return;
  end if;
  return query select v_uid, v_email, 'usuario'::text;
end $$;

-- gravação interna (gatilhos): falha aqui NUNCA quebra a operação de verdade
create or replace function public._auditoria_gravar(
  p_tipo text, p_usuario_id uuid, p_email text, p_papel text,
  p_detalhe jsonb default '{}'::jsonb, p_dispositivo text default null,
  p_sessao text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.eventos_auditoria (usuario_id, email, papel, tipo, detalhe, ip_hash, dispositivo, sessao_id)
  values (p_usuario_id, nullif(left(lower(coalesce(p_email, '')), 254), ''), p_papel, p_tipo,
          public._auditoria_detalhe_limpo(p_detalhe), public._auditoria_ip_hash(),
          nullif(left(coalesce(p_dispositivo, ''), 80), ''),
          case when coalesce(p_sessao, '') ~ '^[A-Za-z0-9-]{8,64}$' then p_sessao end);
exception when others then
  return; -- auditoria nunca derruba login, agenda ou consulta
end $$;

-- ---------- registro chamado pela tela ----------
-- Tipos aceitos por aqui são só os de acesso/uso da própria pessoa; cadastro e
-- consulta entram por gatilho no banco (não dá para forjar pela tela).
-- Sem login (anon) só entra login_falha, com teto por e-mail contra abuso.
create or replace function public.auditoria_registrar(
  p_tipo text, p_detalhe jsonb default '{}'::jsonb,
  p_dispositivo text default null, p_sessao text default null,
  p_email text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ator record;
  v_email text := nullif(left(lower(trim(coalesce(p_email, ''))), 254), '');
begin
  if p_tipo is null or p_tipo not in
     ('login_sucesso','login_falha','logout','agenda_aberta','tela_visitada',
      'link_compartilhado','link_gerado') then
    return;
  end if;
  select * into v_ator from public._auditoria_ator(null);
  if v_ator.papel = 'anonimo' then
    if p_tipo <> 'login_falha' then return; end if;
    if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return; end if;
    if (select count(*) from public.eventos_auditoria
         where tipo = 'login_falha' and email = v_email
           and criado_em > now() - interval '1 hour') >= 60 then
      return; -- teto contra enxurrada de falhas forjadas
    end if;
    perform public._auditoria_gravar('login_falha', null, v_email, 'anonimo',
                                     p_detalhe, p_dispositivo, p_sessao);
    return;
  end if;
  -- uso da tela só interessa da equipe/master; paciente não gera evento de uso
  if p_tipo in ('agenda_aberta','tela_visitada','link_compartilhado','link_gerado')
     and v_ator.papel not in ('master','medico','secretaria') then
    return;
  end if;
  perform public._auditoria_gravar(p_tipo, v_ator.usuario_id, v_ator.email, v_ator.papel,
                                   p_detalhe, p_dispositivo, p_sessao);
exception when others then
  return;
end $$;
revoke all on function public.auditoria_registrar(text, jsonb, text, text, text) from public;
grant execute on function public.auditoria_registrar(text, jsonb, text, text, text) to anon, authenticated;

-- ---------- gatilhos: cadastro e consulta (valem venha de onde vier) ----------
create or replace function public._auditoria_clinic_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._auditoria_gravar('cadastro_criado', null, new.email, 'medico',
    jsonb_build_object('clinic_id', new.id::text, 'origem', 'cadastro'));
  return new;
exception when others then return new;
end $$;
drop trigger if exists auditoria_cadastro_criado on public.clinics;
create trigger auditoria_cadastro_criado after insert on public.clinics
  for each row execute function public._auditoria_clinic_insert();

create or replace function public._auditoria_clinic_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old text := substring(coalesce(old.master_notes, '') from '\[consultaon:aprovacao=(pendente|aprovado|recusado)\]');
  v_new text := substring(coalesce(new.master_notes, '') from '\[consultaon:aprovacao=(pendente|aprovado|recusado)\]');
  v_ator record;
begin
  if v_new is distinct from v_old and v_new in ('aprovado','recusado') then
    select * into v_ator from public._auditoria_ator(new.id);
    perform public._auditoria_gravar(
      case when v_new = 'aprovado' then 'cadastro_aprovado' else 'cadastro_recusado' end,
      v_ator.usuario_id, v_ator.email, v_ator.papel,
      jsonb_build_object('clinic_id', new.id::text, 'origem', 'painel_master',
                         'motivo', coalesce(new.email, '')));
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists auditoria_cadastro_decisao on public.clinics;
create trigger auditoria_cadastro_decisao after update of master_notes on public.clinics
  for each row execute function public._auditoria_clinic_update();

create or replace function public._auditoria_appt_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ator record;
begin
  select * into v_ator from public._auditoria_ator(new.clinic_id);
  perform public._auditoria_gravar('consulta_marcada', v_ator.usuario_id, v_ator.email, v_ator.papel,
    jsonb_build_object('clinic_id', new.clinic_id::text, 'consulta_id', new.id::text,
                       'status', new.status,
                       'origem', case when new.booked_by_patient then 'paciente' else 'consultorio' end));
  return new;
exception when others then return new;
end $$;
drop trigger if exists auditoria_consulta_marcada on public.appointments;
create trigger auditoria_consulta_marcada after insert on public.appointments
  for each row execute function public._auditoria_appt_insert();

create or replace function public._auditoria_appt_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ator record;
begin
  if new.status = 'cancelado' and old.status is distinct from 'cancelado' then
    select * into v_ator from public._auditoria_ator(new.clinic_id);
    perform public._auditoria_gravar('consulta_cancelada', v_ator.usuario_id, v_ator.email,
      case when coalesce(new.auto_cancelled, false) and v_ator.papel = 'anonimo' then 'sistema' else v_ator.papel end,
      jsonb_build_object('clinic_id', new.clinic_id::text, 'consulta_id', new.id::text,
                         'status', new.status,
                         'origem', case when coalesce(new.auto_cancelled, false) then 'automatico'
                                        when v_ator.papel = 'paciente' then 'paciente'
                                        else 'consultorio' end));
  end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists auditoria_consulta_cancelada on public.appointments;
create trigger auditoria_consulta_cancelada after update of status on public.appointments
  for each row execute function public._auditoria_appt_update();

-- ---------- resumo só do master ----------
-- Cada bloco é isolado: um ranking que falhar volta vazio e o erro aparece em
-- "avisos" (só o master lê), sem zerar o painel inteiro.
create or replace function public.auditoria_resumo(p_dias int default 1) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_dias int := case when p_dias in (1, 7, 30) then p_dias else 1 end;
  v_desde timestamptz;
  v_out jsonb := '{}'::jsonb;
  v_avisos jsonb := '[]'::jsonb;
  v_bloco jsonb;
begin
  if not public.is_master() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  v_desde := case when v_dias = 1
    then date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
    else now() - make_interval(days => v_dias) end;
  v_out := jsonb_build_object('dias', v_dias, 'desde', v_desde);

  begin
    select jsonb_build_object(
      'eventos', count(*),
      'logins', count(*) filter (where tipo = 'login_sucesso'),
      'falhas', count(*) filter (where tipo = 'login_falha'),
      'ativos', count(distinct email) filter (where email is not null and papel in ('master','medico','secretaria')
        and tipo in ('login_sucesso','logout','agenda_aberta','tela_visitada','link_compartilhado','link_gerado')),
      'cadastros', count(*) filter (where tipo = 'cadastro_criado'),
      'aprovados', count(*) filter (where tipo = 'cadastro_aprovado'),
      'recusados', count(*) filter (where tipo = 'cadastro_recusado'),
      'marcadas', count(*) filter (where tipo = 'consulta_marcada'),
      'canceladas', count(*) filter (where tipo = 'consulta_cancelada'),
      'links', count(*) filter (where tipo in ('link_compartilhado','link_gerado')),
      'agenda', count(*) filter (where tipo = 'agenda_aberta'))
      into v_bloco from public.eventos_auditoria where criado_em >= v_desde;
    v_out := v_out || jsonb_build_object('totais', coalesce(v_bloco, '{}'::jsonb));
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'totais', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) into v_bloco from (
      select criado_em, email, papel, dispositivo from public.eventos_auditoria
       where tipo = 'login_sucesso' and criado_em >= v_desde
       order by criado_em desc limit 30) x;
    v_out := v_out || jsonb_build_object('logins_recentes', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'logins_recentes', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) into v_bloco from (
      select criado_em, email, detalhe->>'motivo' as motivo, dispositivo
        from public.eventos_auditoria
       where tipo = 'login_falha' and criado_em >= v_desde
       order by criado_em desc limit 30) x;
    v_out := v_out || jsonb_build_object('falhas_recentes', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'falhas_recentes', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(y order by y.falhas desc), '[]'::jsonb) into v_bloco from (
      select email, count(*) as falhas, max(criado_em) as ultima
        from public.eventos_auditoria
       where tipo = 'login_falha' and criado_em >= v_desde and email is not null
       group by email order by count(*) desc limit 10) y;
    v_out := v_out || jsonb_build_object('falhas_por_email', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'falhas_por_email', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(y order by y.eventos desc), '[]'::jsonb) into v_bloco from (
      select email, max(papel) as papel, count(*) as eventos,
             count(*) filter (where tipo = 'login_sucesso') as logins,
             max(criado_em) as ultimo
        from public.eventos_auditoria
       where criado_em >= v_desde and email is not null
         and papel in ('master','medico','secretaria')
         and tipo in ('login_sucesso','logout','agenda_aberta','tela_visitada',
                      'link_compartilhado','link_gerado','consulta_marcada','consulta_cancelada')
       group by email order by count(*) desc limit 15) y;
    v_out := v_out || jsonb_build_object('mais_ativos', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'mais_ativos', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(y order by y.total desc), '[]'::jsonb) into v_bloco from (
      select tipo, count(*) as total from public.eventos_auditoria
       where criado_em >= v_desde group by tipo order by count(*) desc) y;
    v_out := v_out || jsonb_build_object('por_tipo', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'por_tipo', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(y order by y.marcadas desc), '[]'::jsonb) into v_bloco from (
      select c.name as consultorio, c.doctor_name as medico,
             count(*) filter (where e.tipo = 'consulta_marcada') as marcadas,
             count(*) filter (where e.tipo = 'consulta_cancelada') as canceladas
        from public.eventos_auditoria e
        join public.clinics c on c.id::text = e.detalhe->>'clinic_id'
       where e.criado_em >= v_desde and e.tipo in ('consulta_marcada','consulta_cancelada')
       group by c.name, c.doctor_name
       order by count(*) filter (where e.tipo = 'consulta_marcada') desc limit 15) y;
    v_out := v_out || jsonb_build_object('consultas_por_consultorio', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'consultas_por_consultorio', 'erro', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) into v_bloco from (
      select e.criado_em, e.tipo, e.email as quem, e.detalhe->>'motivo' as cadastro,
             c.name as consultorio, c.doctor_name as medico
        from public.eventos_auditoria e
        left join public.clinics c on c.id::text = e.detalhe->>'clinic_id'
       where e.tipo in ('cadastro_criado','cadastro_aprovado','cadastro_recusado')
         and e.criado_em >= v_desde
       order by e.criado_em desc limit 20) x;
    v_out := v_out || jsonb_build_object('cadastros_recentes', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'cadastros_recentes', 'erro', sqlerrm);
  end;

  begin
    -- aprovados (mesma regra da tela/migração 013) que nunca entraram
    select coalesce(jsonb_agg(x order by x.criado_em), '[]'::jsonb) into v_bloco from (
      select c.created_at as criado_em, c.name as consultorio, c.doctor_name as medico,
             lower(coalesce(m.email, c.email)) as email
        from public.clinics c
        left join public.clinic_members m on m.clinic_id = c.id and m.role = 'medico'
       where (case
                when coalesce(c.master_notes, '') ~ '\[consultaon:aprovacao=aprovado\]' then true
                when coalesce(c.master_notes, '') ~ '\[consultaon:aprovacao=(pendente|recusado)\]' then false
                when c.plan_status = 'ativo' then true
                when c.created_at < timestamptz '2026-12-22T11:53:00Z' then true
                else false end)
         and lower(coalesce(m.email, c.email, '')) not in (select email from public.platform_admins)
         and not exists (select 1 from public.eventos_auditoria e
                          where e.tipo = 'login_sucesso'
                            and e.email = lower(coalesce(m.email, c.email, '')))
       order by c.created_at limit 50) x;
    v_out := v_out || jsonb_build_object('nunca_entraram', v_bloco);
  exception when others then
    v_avisos := v_avisos || jsonb_build_object('bloco', 'nunca_entraram', 'erro', sqlerrm);
  end;

  return v_out || jsonb_build_object('avisos', v_avisos);
end $$;
revoke all on function public.auditoria_resumo(int) from public, anon;
grant execute on function public.auditoria_resumo(int) to authenticated;

-- ---------- retenção ~180 dias (manual, só master, sem rotina nova) ----------
create or replace function public.auditoria_limpar_antigos() returns bigint
language plpgsql security definer set search_path = public as $$
declare v_n bigint;
begin
  if not public.is_master() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  delete from public.eventos_auditoria where criado_em < now() - interval '180 days';
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.auditoria_limpar_antigos() from public, anon;
grant execute on function public.auditoria_limpar_antigos() to authenticated;

revoke all on function public._auditoria_email_token() from public, anon, authenticated;
revoke all on function public._auditoria_ip_hash() from public, anon, authenticated;
revoke all on function public._auditoria_detalhe_limpo(jsonb) from public, anon, authenticated;
revoke all on function public._auditoria_ator(uuid) from public, anon, authenticated;
revoke all on function public._auditoria_gravar(text, uuid, text, text, jsonb, text, text) from public, anon, authenticated;
