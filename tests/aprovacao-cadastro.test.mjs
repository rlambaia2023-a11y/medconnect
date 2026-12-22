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

console.log(`\n${n} testes passaram.`);
