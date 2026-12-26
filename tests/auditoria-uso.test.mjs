// ConsultaOn — testes da auditoria de acesso e uso (26/12/2026).
// Rodar da raiz do repositório: node tests/auditoria-uso.test.mjs
// Não cria usuário nem toca produção: regras puras da tela + conferência dos
// trechos publicados em src/, dist/ e na migração 014. O comportamento no
// banco (gatilhos, permissões, resumo) é provado em tests/auditoria-pg.test.mjs.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const core = readFileSync('src/core.js', 'utf8');
const seg = core.split('/* auditoria:inicio */')[1].split('/* auditoria:fim */')[0];
const { dispositivoResumido, detalheAuditoriaLimpo, telaAuditoria } =
  new Function(seg + '; return { dispositivoResumido, detalheAuditoriaLimpo, telaAuditoria };')();

let n = 0;
const ok = (nome, fn) => { fn(); n++; console.log('ok -', nome); };

ok('dispositivo resumido, sem guardar o navegador inteiro', () => {
  assert.equal(dispositivoResumido('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit Safari/604.1'), 'celular · Safari · iOS');
  assert.equal(dispositivoResumido('Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36'), 'computador · Chrome · Windows');
  assert.equal(dispositivoResumido(''), null);
});

ok('detalhe só com chave conhecida: senha/token/telefone não vão', () => {
  const limpo = detalheAuditoriaLimpo({
    motivo: 'credenciais', tela: 'agenda', senha: 'abc12345', token: 'xyz',
    telefone: '71999990000', paciente: 'Maria', aninhado: { a: 1 }, longo: 'x'.repeat(500),
  });
  assert.deepEqual(Object.keys(limpo).sort(), ['motivo', 'tela']);
  assert.equal(detalheAuditoriaLimpo({ motivo: 'x'.repeat(500) }).motivo.length, 160);
});

ok('só tela principal da equipe vira evento de uso', () => {
  assert.equal(telaAuditoria('/agenda'), 'agenda');
  assert.equal(telaAuditoria('/painel'), 'inicio');
  assert.equal(telaAuditoria('/minha-area'), null);
  assert.equal(telaAuditoria('/m/dra-ana'), null);
  assert.equal(telaAuditoria('/consulta/123'), null);
});

// comportamento publicado: eventos ligados e tela só do master, em src/ e dist/
const shell = readFileSync('src/shell.js', 'utf8');
const cfg = readFileSync('src/pages-config.js', 'utf8');
const pag = readFileSync('src/pages-auditoria.js', 'utf8');
const dist = readFileSync('dist/index.html', 'utf8');
const mig = readFileSync('supabase/migrations/014_auditoria_uso.sql', 'utf8');

ok('login registra sucesso e falha (sem a senha)', () => {
  assert.match(core, /registrarAuditoria\('login_sucesso'/);
  assert.match(core, /registrarAuditoria\('login_falha', \{ motivo: e\.net \? 'sem_conexao' : 'credenciais'/);
  assert.match(core, /motivo: blocked === 'recusado' \? 'cadastro_recusado' : 'aguardando_aprovacao'/);
  assert.doesNotMatch(core, /registrarAuditoria\([^)]*password/);
});

ok('logout, agenda, tela e link registrados; falha nunca quebra a tela', () => {
  assert.match(core, /registrarAuditoria\('logout'/);
  assert.match(core, /registrarAuditoria\('agenda_aberta'/);
  assert.match(core, /registrarAuditoria\('tela_visitada'/);
  assert.match(core, /registrarAuditoria\('link_compartilhado', \{ canal: 'copiar' \}\)/);
  assert.match(core, /registrarAuditoria\('link_compartilhado', \{ canal: 'whatsapp' \}\)/);
  assert.match(cfg, /registrarAuditoria\('link_gerado', \{ canal: 'endereco_alterado' \}\)/);
  assert.match(core, /\.catch\(\(\) => \{ \}\)/);
});

ok('tela Auditoria e Uso só do master, com filtro Hoje/7/30 dias', () => {
  assert.match(pag, /route\('\/auditoria'/);
  assert.match(pag, /\{ need: 'master' \}\)/);
  assert.match(pag, /\[1, 'Hoje'\], \[7, '7 dias'\], \[30, '30 dias'\]/);
  assert.match(pag, /auditoria_resumo/);
  assert.match(shell, /#\/auditoria/);
  assert.match(dist, /Auditoria e Uso/);
  assert.match(dist, /auditoria_registrar/);
});

ok('sem a migração, a tela avisa em vez de fingir que registra', () => {
  assert.match(pag, /Registro ainda não ligado no banco/);
  assert.match(pag, /014_auditoria_uso\.sql/);
});

ok('migração aditiva, autocurativa e sem dado de paciente', () => {
  assert.match(mig, /create table if not exists public\.eventos_auditoria/);
  for (const col of ['criado_em', 'usuario_id', 'email', 'papel', 'tipo', 'detalhe', 'ip_hash', 'dispositivo', 'sessao_id'])
    assert.match(mig, new RegExp(`add column if not exists ${col}`));
  assert.match(mig, /enable row level security/);
  assert.match(mig, /revoke all on table public\.eventos_auditoria from public, anon, authenticated/);
  assert.match(mig, /create trigger auditoria_consulta_marcada/);
  assert.match(mig, /create trigger auditoria_consulta_cancelada/);
  assert.match(mig, /create trigger auditoria_cadastro_decisao/);
  assert.doesNotMatch(mig, /new\.reason|patients\.name|patient_id::text/);
});

console.log(`\n${n} testes OK`);
