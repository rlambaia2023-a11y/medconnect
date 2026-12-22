// ConsultaOn — testes da aprovação do cadastro pelo administrador master.
// Rodar da raiz do repositório: node tests/aprovacao-cadastro.test.mjs
// Não cria usuário nem toca produção: simula os estados do consultório e
// confere os trechos publicados em src/ e dist/.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const core = readFileSync('src/core.js', 'utf8');
const seg = core.split('/* aprovacao:inicio */')[1].split('/* aprovacao:fim */')[0];
const { clinicApproval, approvalBlocked, approvalMessage, withApprovalMark, approvalNotes } =
  new Function(seg + '; return { clinicApproval, approvalBlocked, approvalMessage, withApprovalMark, approvalNotes };')();

const antes = '2026-12-01T12:00:00Z';   // consultório criado antes da regra (22/12/2026)
const depois = '2026-12-23T12:00:00Z';  // cadastro novo, já com a regra valendo
let n = 0;
const ok = (nome, fn) => { fn(); n++; console.log('ok -', nome); };

// quem já estava no sistema nunca é travado
ok('ativo antigo entra', () => assert.equal(clinicApproval({ plan_status: 'ativo', created_at: antes }), 'aprovado'));
ok('em teste antigo entra', () => assert.equal(clinicApproval({ plan_status: 'teste', created_at: antes }), 'aprovado'));
ok('suspenso antigo entra (para ver o plano/pagar)', () => assert.equal(clinicApproval({ plan_status: 'suspenso', created_at: antes }), 'aprovado'));
ok('ativo novo sem marca não é travado', () => assert.equal(clinicApproval({ plan_status: 'ativo', created_at: depois }), 'aprovado'));
ok('sem consultório (paciente/master) não é travado', () => assert.equal(approvalBlocked(null), null));

// fluxo simulado: cadastro -> pendente -> master aprova -> entra
ok('cadastro novo nasce pendente', () => {
  const c = { plan_status: 'teste', created_at: depois, master_notes: null };
  assert.equal(clinicApproval(c), 'pendente');
  assert.equal(approvalBlocked(c), 'pendente');
  assert.match(approvalMessage('pendente'), /aguardando aprovação do administrador master/);
});
ok('aprovado pelo master entra normalmente', () => {
  const c = { plan_status: 'teste', created_at: depois, master_notes: withApprovalMark('', 'aprovado') };
  assert.equal(clinicApproval(c), 'aprovado');
  assert.equal(approvalBlocked(c), null);
});
ok('recusado/desativado tem mensagem própria', () => {
  const c = { plan_status: 'suspenso', created_at: depois, master_notes: withApprovalMark('conferir CRM', 'recusado') };
  assert.equal(clinicApproval(c), 'recusado');
  assert.match(approvalMessage('recusado'), /recusado\/desativado pelo administrador master/);
  assert.equal(approvalNotes(c), 'conferir CRM'); // anotação do master é preservada sem a marca
});
ok('master pode voltar um consultório antigo para pendente', () => {
  const c = { plan_status: 'teste', created_at: antes, master_notes: withApprovalMark(null, 'pendente') };
  assert.equal(clinicApproval(c), 'pendente');
});
ok('trocar a marca não duplica nem perde anotação', () => {
  const notes = withApprovalMark(withApprovalMark('obs', 'pendente'), 'aprovado');
  assert.equal((notes.match(/consultaon:aprovacao/g) || []).length, 1);
  assert.equal(approvalNotes({ master_notes: notes }), 'obs');
});

// comportamento publicado: cadastro volta para entrar, login barra pendente,
// master aprova/recusa no painel existente — em src/ e no dist/ que a Railway serve
const pub = readFileSync('src/pages-public.js', 'utf8');
const cfg = readFileSync('src/pages-config.js', 'utf8');
const dist = readFileSync('dist/index.html', 'utf8');
ok('cadastro concluído volta para a tela de entrar com aviso', () => {
  assert.match(pub, /go\('#\/entrar\?cadastro=pendente'\)/);
  assert.match(pub, /aguardando aprovação do administrador master do ConsultaOn/);
  assert.doesNotMatch(pub.split("onForm('signupDoctor'")[1].split('});')[0], /#\/painel/);
});
ok('pendente tentando entrar recebe a mensagem e a sessão é encerrada', () => {
  assert.match(core, /approvalBlocked\(S\.clinic\)/);
  assert.match(core, /clearSession\(\); throw new Error\(approvalMessage\(blocked\)\)/);
  assert.match(core, /#\/entrar\?aviso=/);
});
ok('master aprova e recusa no painel existente', () => {
  assert.match(cfg, /data-act="mApprove"/);
  assert.match(cfg, /data-act="mReject"/);
  assert.match(cfg, /Aprovação do cadastro/);
});
ok('dist publicado contém a mesma regra', () => {
  for (const trecho of ['aguardando aprovação do administrador master', "go('#/entrar?cadastro=pendente')", 'data-act="mApprove"', 'clinicApproval'])
    assert.ok(dist.includes(trecho), 'faltou no dist: ' + trecho);
});


// item 5 da auditoria de 22/12/2026: página pública, preço, privacidade e banco
const priv = readFileSync('src/legal/privacidade.html', 'utf8');
const termos = readFileSync('src/legal/termos.html', 'utf8');
const mig013 = readFileSync('supabase/migrations/013_aprovacao_no_banco.sql', 'utf8');
const mig011 = readFileSync('supabase/migrations/011_cobranca_asaas.sql', 'utf8');
const distTsx = readFileSync('dist/index.tsx', 'utf8');

ok('página pública não promete link na hora nem em 1 minuto', () => {
  assert.doesNotMatch(pub, /pronto na hora/);
  assert.doesNotMatch(pub, /[Ee]m 1 minuto/);
  assert.match(pub, /aguardando a aprovação do administrador master/);
  assert.match(pub, /14 dias grátis depois da aprovação/);
});
ok('preço público vem de billing_plans, com reserva igual à migração 011', () => {
  assert.match(pub, /db\.list\('billing_plans'/);
  assert.match(mig011, /\('mensal', 'Mensal', 'MONTHLY', 1, 99\.00/);
  assert.match(mig011, /\('anual', 'Anual', 'YEARLY', 12, 990\.00, '2 meses grátis'/);
  assert.match(pub, /price: 99/);
  assert.match(pub, /price: 990, note: '2 meses grátis'/);
  assert.match(pub, /assinatura é paga pelo Asaas, por PIX, boleto ou cartão/);
});
ok('privacidade cita o Asaas da assinatura (uso confirmado no código)', () => {
  assert.match(priv, /cobrança da assinatura do consultório \(Asaas/);
  assert.match(priv, /CPF ou CNPJ, nome e e-mail de quem paga/);
  assert.match(priv, /sem passar pelo Asaas/); // consulta paciente->consultório é direta
  assert.match(termos, /aprovação do administrador master/);
  assert.match(termos, /cobrada pelo Asaas/);
});
ok('migração 013 trava pendente no banco sem apagar nada', () => {
  assert.match(mig013, /create or replace function public\.clinic_approved/);
  assert.match(mig013, /2026-12-22T11:53:00Z/); // mesma data da regra na tela
  assert.match(mig013, /as restrictive to authenticated/);
  assert.match(mig013, /_staff_clinic_blocked\(clinic_id\)/);
  assert.match(mig013, /create policy aprovacao_staff_upd on public\.clinics as restrictive/);
  assert.match(mig013, /create policy aprovacao_staff on storage\.objects as restrictive/);
  assert.match(mig013, /clinic_approved\(c\)\s+and \(c\.plan_status = 'ativo'/); // _clinic_open
  assert.match(mig013, /create policy bp_read_public on public\.billing_plans for select to anon using \(active\)/);
  // aditiva: nenhuma destruição de tabela, coluna ou dado
  assert.doesNotMatch(mig013, /drop table|drop column|truncate|delete from|alter table .* drop/i);
});
ok('funções do servidor exigem consultório aprovado (master livre)', () => {
  for (const f of ['conta', 'cobranca', 'google']) {
    const fn = readFileSync(`supabase/functions/${f}/index.ts`, 'utf8');
    assert.match(fn, /function clinicApproved\(c: any\)/, f);
    assert.match(fn, /clinicIsApproved\(/, f);
    assert.match(fn, /2026-12-22T11:53:00Z/, f);
  }
  const cob = readFileSync('supabase/functions/cobranca/index.ts', 'utf8');
  assert.match(cob, /pendente não assina para furar a aprovação/);
});
ok('dist publicado contém planos, aprovação e privacidade com Asaas', () => {
  for (const trecho of ['Enviar cadastro para aprovação', '14 dias grátis depois da aprovação', 'billing_plans'])
    assert.ok(dist.includes(trecho), 'faltou no dist/index.html: ' + trecho);
  assert.ok(distTsx.includes('cobrança da assinatura do consultório (Asaas'), 'faltou Asaas na privacidade do dist/index.tsx');
  assert.doesNotMatch(dist, /pronto na hora/);
});

console.log(`\n${n} testes passaram.`);
