// ConsultaOn — migração 014 contra Postgres real descartável (PGlite/WASM).
// Rodar da raiz: npm i --no-save @electric-sql/pglite && node tests/auditoria-pg.test.mjs
// Dois cenários: sem tabela e com tabela parcial antiga. Não toca produção.
// Simula o mínimo do Supabase: schema auth (uid/jwt via settings), papéis
// anon/authenticated, platform_admins, clinics, clinic_members, patients,
// appointments e is_master() iguais aos da migração 001.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

let PGlite;
try { ({ PGlite } = await import('@electric-sql/pglite')); }
catch {
  console.error('Falta o Postgres descartável de teste: npm i --no-save @electric-sql/pglite');
  process.exit(2);
}
const MIG = readFileSync(process.argv[2] || 'supabase/migrations/014_auditoria_uso.sql', 'utf8');
let n = 0;
const ok = (nome, cond) => { assert.ok(cond, nome); n++; console.log('ok -', nome); };

const BASE = `
create role anon; create role authenticated;
create schema auth;
create table auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as
$$ select jsonb_build_object('email', nullif(current_setting('test.email', true), '')) $$;
create table public.platform_admins (email text primary key);
insert into public.platform_admins values ('master@consultaon.test');
create table public.clinics (
  id uuid primary key default gen_random_uuid(), slug text, name text, doctor_name text,
  email text, plan_status text not null default 'teste', master_notes text,
  owner_id uuid, created_at timestamptz not null default now());
create table public.clinic_members (
  clinic_id uuid references public.clinics(id), user_id uuid, role text not null default 'medico',
  name text, email text, primary key (clinic_id, user_id));
create table public.patients (
  id uuid primary key default gen_random_uuid(), clinic_id uuid, user_id uuid, name text, email text);
create table public.appointments (
  id uuid primary key default gen_random_uuid(), clinic_id uuid not null, patient_id uuid not null,
  status text not null default 'confirmado', booked_by_patient boolean not null default true,
  auto_cancelled boolean not null default false, created_at timestamptz not null default now());
create or replace function public.is_master() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from platform_admins where email = lower(coalesce(auth.jwt()->>'email',''))) $$;
alter table public.clinics enable row level security;
create policy clinics_all on public.clinics for all using (true) with check (true);
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
`;

const MASTER = ['11111111-1111-1111-1111-111111111111', 'master@consultaon.test'];
const MEDICO = ['22222222-2222-2222-2222-222222222222', 'ana@clinica.test'];
const PACIENTE = ['33333333-3333-3333-3333-333333333333', 'paciente@exemplo.test'];

async function como(db, [uid, email], role, sql) {
  await db.exec(`select set_config('test.uid', '${uid}', false), set_config('test.email', '${email}', false); set role ${role};`);
  try { return await db.query(sql); }
  finally { await db.exec('reset role;'); }
}
async function anon(db, sql) {
  await db.exec(`select set_config('test.uid', '', false), set_config('test.email', '', false); set role anon;`);
  try { return await db.query(sql); }
  finally { await db.exec('reset role;'); }
}

async function cenario(nome, prepara) {
  console.log('\n== cenário:', nome);
  const db = new PGlite();
  await db.exec(BASE);
  if (prepara) await db.exec(prepara);
  await db.exec(MIG);
  await db.exec(MIG); // idempotente: rodar de novo não quebra nem duplica
  const cols = (await db.query(
    `select column_name from information_schema.columns where table_name='eventos_auditoria' order by 1`)).rows.map(r => r.column_name);
  ok('tabela completa com as 10 colunas', JSON.stringify(cols) === JSON.stringify(
    ['criado_em','detalhe','dispositivo','email','id','ip_hash','papel','sessao_id','tipo','usuario_id']));

  // cadastro novo (gatilho) + aprovação pelo master (gatilho com quem fez)
  const c1 = (await db.query(
    `insert into public.clinics (slug,name,doctor_name,email,owner_id,created_at)
     values ('dra-ana','Consultório Dra. Ana','Dra. Ana Lima','ana@clinica.test','${MEDICO[0]}', now())
     returning id`)).rows[0].id;
  await db.query(`insert into public.clinic_members values ('${c1}','${MEDICO[0]}','medico','Dra. Ana','ana@clinica.test')`);
  await como(db, MASTER, 'authenticated',
    `update public.clinics set master_notes='[consultaon:aprovacao=aprovado]' where id='${c1}'`);
  // consultório aprovado que nunca entrou
  const c2 = (await db.query(
    `insert into public.clinics (slug,name,doctor_name,email,plan_status,created_at)
     values ('dr-beto','Consultório Dr. Beto','Dr. Beto','beto@clinica.test','ativo', now()) returning id`)).rows[0].id;

  // login_falha anônimo (com senha/token no detalhe: têm de sumir) + forja recusada
  await anon(db, `select public.auditoria_registrar('login_falha',
    '{"motivo":"credenciais","senha":"abc12345","token":"xyz","telefone":"71999990000"}'::jsonb,
    'celular · Safari · iOS', 'sessao-teste-1', 'ANA@clinica.test')`);
  await anon(db, `select public.auditoria_registrar('login_sucesso', '{}'::jsonb, null, null, 'ana@clinica.test')`);
  await anon(db, `select public.auditoria_registrar('consulta_marcada', '{}'::jsonb, null, null, 'ana@clinica.test')`);

  // login do médico + uso; paciente entra mas sem e-mail/id no log
  await como(db, MEDICO, 'authenticated',
    `select public.auditoria_registrar('login_sucesso','{"origem":"entrar"}'::jsonb,'computador · Chrome · Windows','sessao-ana-1', null)`);
  await como(db, MEDICO, 'authenticated',
    `select public.auditoria_registrar('agenda_aberta','{"tela":"agenda"}'::jsonb,null,'sessao-ana-1', null)`);
  await como(db, MEDICO, 'authenticated',
    `select public.auditoria_registrar('link_compartilhado','{"canal":"copiar"}'::jsonb,null,'sessao-ana-1', null)`);
  await db.query(`insert into public.patients (clinic_id,user_id,name,email) values ('${c1}','${PACIENTE[0]}','Paciente Exemplo','paciente@exemplo.test')`);
  await como(db, PACIENTE, 'authenticated',
    `select public.auditoria_registrar('login_sucesso','{}'::jsonb,null,null,null)`);
  await como(db, PACIENTE, 'authenticated',
    `select public.auditoria_registrar('agenda_aberta','{}'::jsonb,null,null,null)`);

  // consulta marcada pelo paciente e cancelada por ele (gatilhos, sem dado dele)
  const pat = (await db.query(`select id from public.patients limit 1`)).rows[0].id;
  const ap = (await como(db, PACIENTE, 'authenticated',
    `insert into public.appointments (clinic_id,patient_id,booked_by_patient) values ('${c1}','${pat}',true) returning id`)).rows[0].id;
  await como(db, PACIENTE, 'authenticated',
    `update public.appointments set status='cancelado' where id='${ap}'`);
  // consulta marcada pela equipe
  await como(db, MEDICO, 'authenticated',
    `insert into public.appointments (clinic_id,patient_id,booked_by_patient) values ('${c1}','${pat}',false)`);

  const ev = (await db.query(
    `select tipo,email,papel,detalhe::text as d from public.eventos_auditoria order by id`)).rows;
  const por = t => ev.filter(e => e.tipo === t);
  console.log('eventos:', ev.map(e => `${e.tipo}(${e.papel}/${e.email || '-'})`).join(' '));
  ok('cadastro_criado x2 (gatilho)', por('cadastro_criado').length === 2);
  ok('cadastro_aprovado com quem fez (master)', por('cadastro_aprovado').length === 1 && por('cadastro_aprovado')[0].email === MASTER[1]);
  ok('login_falha anônimo gravado, e-mail normalizado', por('login_falha').length === 1 && por('login_falha')[0].email === 'ana@clinica.test');
  ok('senha/token/telefone fora do detalhe', !/abc12345|xyz|71999990000|senha|token/.test(por('login_falha')[0].d));
  ok('anon não forja login_sucesso nem consulta_marcada', por('login_sucesso').length === 2 && por('consulta_marcada').length === 2);
  ok('login do médico com papel medico', por('login_sucesso').some(e => e.email === 'ana@clinica.test' && e.papel === 'medico'));
  ok('login do paciente sem e-mail no log', por('login_sucesso').some(e => e.papel === 'paciente' && !e.email));
  ok('paciente não gera evento de uso', por('agenda_aberta').length === 1 && por('link_compartilhado').length === 1);
  ok('consulta do paciente: origem paciente, sem e-mail dele',
     por('consulta_marcada').some(e => e.papel === 'paciente' && !e.email && e.d.includes('"origem": "paciente"')));
  ok('cancelamento do paciente sem e-mail dele',
     por('consulta_cancelada').length === 1 && !por('consulta_cancelada')[0].email);
  ok('nenhum dado de paciente em evento nenhum', !JSON.stringify(ev).includes('paciente@exemplo.test'));

  // leitura direta barrada para médico e anon; resumo só do master
  let negou = 0;
  try { await como(db, MEDICO, 'authenticated', `select * from public.eventos_auditoria`); } catch { negou++; }
  try { await anon(db, `select * from public.eventos_auditoria`); } catch { negou++; }
  try { await como(db, MEDICO, 'authenticated', `select public.auditoria_resumo(1)`); } catch { negou++; }
  try { await anon(db, `select public.auditoria_resumo(1)`); } catch { negou++; }
  ok('leitura direta e resumo barrados p/ médico e anon (4/4)', negou === 4);

  const r = (await como(db, MASTER, 'authenticated', `select public.auditoria_resumo(1) as r`)).rows[0].r;
  console.log('resumo totais:', JSON.stringify(r.totais), '| avisos:', JSON.stringify(r.avisos));
  ok('resumo sem avisos de erro', Array.isArray(r.avisos) && r.avisos.length === 0);
  ok('totais batem', r.totais.logins === 2 && r.totais.falhas === 1 && r.totais.marcadas === 2 &&
     r.totais.canceladas === 1 && r.totais.aprovados === 1 && r.totais.links === 1 && r.totais.agenda === 1);
  ok('mais_ativos traz a médica', r.mais_ativos.some(x => x.email === 'ana@clinica.test'));
  ok('falhas_por_email traz a médica', r.falhas_por_email[0]?.email === 'ana@clinica.test' && r.falhas_por_email[0]?.falhas === 1);
  ok('consultas por consultório', r.consultas_por_consultorio[0]?.marcadas === 2 && r.consultas_por_consultorio[0]?.canceladas === 1);
  ok('nunca_entraram traz o Dr. Beto e não a Dra. Ana',
     r.nunca_entraram.some(x => x.email === 'beto@clinica.test') && !r.nunca_entraram.some(x => x.email === 'ana@clinica.test'));
  const r30 = (await como(db, MASTER, 'authenticated', `select public.auditoria_resumo(30) as r`)).rows[0].r;
  ok('resumo 30 dias também fecha', r30.dias === 30 && r30.totais.eventos === r.totais.eventos);

  // retenção: evento velho some na limpeza do master; médico não limpa
  await db.query(`insert into public.eventos_auditoria (tipo,criado_em) values ('login_sucesso', now() - interval '200 days')`);
  let limpouMedico = true;
  try { await como(db, MEDICO, 'authenticated', `select public.auditoria_limpar_antigos()`); } catch { limpouMedico = false; }
  const removidos = (await como(db, MASTER, 'authenticated', `select public.auditoria_limpar_antigos() as n`)).rows[0].n;
  ok('limpeza 180d: médico barrado, master remove 1', !limpouMedico && Number(removidos) === 1);
  await db.close();
}

await cenario('sem tabela (primeira vez)', null);
await cenario('tabela parcial antiga (só id e tipo)',
  `create table public.eventos_auditoria (id bigint generated always as identity primary key, tipo text);
   insert into public.eventos_auditoria (tipo) values ('legado');`);
console.log(`\n${n} verificações OK`);
