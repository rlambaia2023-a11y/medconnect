/* ===== PsiCuidar · compartilhamento de pacientes: o psicólogo pede, a administração aprova, o colega só lê ===== */
const SH_ST = { pendente: ['aguardando a administração', 'warn'], aprovado: ['ativo', 'ok'], recusado: ['recusado', 'bad'], encerrado: ['encerrado', ''] };
const SH_SC = { cadastro: 'só o cadastro', prontuario: 'cadastro e prontuário' };
route('/compartilhados', async () => {
  const [mine, recv, col] = await Promise.all([db.list('patient_shares', { eq: { clinic_id: S.clinic.id }, order: 'created_at.desc' }), db.rpc('compartilhados_comigo'), db.rpc('colegas')]);
  const ids = [...new Set(mine.map(s => s.patient_id).filter(Boolean))], ps = ids.length ? await db.list('patients', { in: { id: ids }, select: 'id,name,social_name' }) : [];
  const pn = id => { const p = ps.find(x => x.id === id); return p ? pname(p) : 'Paciente'; }, cn = id => col.find(c => c.id === id)?.doctor_name || 'Colega';
  return html`<div class="pagehead"><h1>Compartilhados</h1><button class="btn primary" data-act="shNew">${icon('plus')} Compartilhar pacientes</button></div>
    <div class="card"><h2>Compartilhados comigo</h2>${recv.length ? html`<div class="list">${recv.map(r => html`<a class="li" href="#/compartilhado/${r.patient_id}"><span class="av">${initials(r.name)}</span><span class="grow"><span class="t">${r.name}</span><span class="tiny muted">de ${r.origem} · ${SH_SC[r.scope]}</span></span>${icon('chev')}</a>`)}</div>` : html`<p class="muted small">Nenhum colega compartilhou pacientes com você.</p>`}</div>
    <div class="card"><h2>O que eu compartilhei</h2>${mine.length ? html`<div class="list">${mine.map(s => html`<div class="li mrow"><span class="grow"><span class="t">${s.patient_id ? pn(s.patient_id) : 'Todos os meus pacientes'} → ${cn(s.to_clinic)}</span><span class="tiny muted">${SH_SC[s.scope]} · pedido em ${fDate(s.created_at)}${s.last_open_at ? ' · aberto por último em ' + fDT(s.last_open_at) : ''}</span><span class="tiny muted">${s.reason}</span></span><span class="pill ${SH_ST[s.status][1]}">${SH_ST[s.status][0]}</span>${['pendente', 'aprovado'].includes(s.status) ? html`<button class="btn sm" data-act="shEnd" data-id="${s.id}">${s.status === 'pendente' ? 'Cancelar' : 'Encerrar'}</button>` : ''}</div>`)}</div>` : html`<p class="muted small">Nada compartilhado. Ninguém além de você vê os seus pacientes.</p>`}</div>`;
}, { need: 'staff', nav: 'compartilhados' });
act('shNew', async el => {
  const [col, ps] = await Promise.all([db.rpc('colegas'), db.list('patients', { eq: { clinic_id: S.clinic.id }, order: 'name', select: 'id,name,social_name' })]);
  if (!col.length) throw new Error('Ainda não há outro(a) psicólogo(a) ativo(a) no sistema.');
  modal('Compartilhar pacientes', String(html`<form data-form="shSave" class="stack">
    <label class="fl">Com quem<select class="in" name="to" required><option value="">Escolha</option>${col.map(c => html`<option value="${c.id}">${c.doctor_name}${c.council ? ' · ' + c.council : ''}</option>`)}</select></label>
    <label class="fl">Quais pacientes<select class="in" name="patient" required><option value="">Escolha</option><option value="todos">Todos os meus pacientes, inclusive os próximos</option>${ps.map(p => html`<option value="${p.id}" ${el.dataset.pid === p.id ? 'selected' : ''}>${pname(p)}</option>`)}</select></label>
    <label class="fl">O que o colega vê<select class="in" name="scope"><option value="cadastro">Só o cadastro e os contatos</option><option value="prontuario">Cadastro e prontuário (anamnese e evoluções)</option></select></label>
    <label class="fl">Motivo<input class="in" name="reason" required minlength="5" maxlength="300" placeholder="Ex.: cobertura de férias"></label><p class="tiny muted">A administração lê o motivo. Não escreva nome nem informação clínica aqui.</p>
    <label class="chk"><input type="checkbox" name="consent" required> Tenho a autorização de quem é atendido e estou compartilhando só o necessário.</label>
    <p class="small muted">O colega só lê, não altera. As anotações restritas, os arquivos, o diário e o financeiro nunca são compartilhados.</p>
    <div class="formerr hidden"></div><button class="btn primary block">Enviar para a administração aprovar</button></form>`));
});
onForm('shSave', async d => { await db.rpc('compartilhar_pedir', { p_to: d.to, p_patient: d.patient === 'todos' ? null : d.patient, p_scope: d.scope, p_reason: d.reason, p_consent: !!d.consent }); closeModal(); toast('Pedido enviado. O acesso só começa depois da aprovação.', 'ok'); go('#/compartilhados'); });
act('shEnd', async el => { if (!await confirmBox('Encerrar este compartilhamento? O acesso termina na hora.', 'Encerrar', true)) return; await db.rpc('compartilhar_encerrar', { p_id: el.dataset.id }); toast('Encerrado.', 'ok'); router(); });
route('/compartilhado/:id', async ({ id }) => {
  const r = await db.rpc('compartilhado_abrir', { p_patient: id }), p = r.cadastro, rec = r.prontuario || {};
  const bloco = (l, v) => v?.trim() ? html`<div class="evo"><b>${l}</b><p>${v}</p></div>` : '';
  return html`<div class="pagehead"><div class="row"><a class="iconbtn" href="#/compartilhados" aria-label="Voltar">${icon('back')}</a><div><h1>${pname(p)}</h1><span class="small muted">Atendido(a) por ${r.origem}${r.council ? ' · ' + r.council : ''}</span></div></div><span class="pill">${icon('lock')} só leitura</span></div>
    <div class="card"><h2>Cadastro</h2><dl class="dl">${[['Nome civil', p.social_name ? p.name : ''], ['WhatsApp', fPhone(p.phone)], ['E-mail', p.email], ['CPF', fCPF(p.cpf)], ['Nascimento', p.birth_date ? fDate(p.birth_date) : ''], ['Cidade', p.session_city], ['Urgência', [p.emergency_name, fPhone(p.emergency_phone)].filter(Boolean).join(' · ')], ['Responsável', [p.guardian_name, fPhone(p.guardian_phone)].filter(Boolean).join(' · ')]].filter(x => x[1]).map(([a, b]) => html`<dt>${a}</dt><dd>${b}</dd>`)}</dl></div>
    ${r.scope === 'prontuario' ? html`<div class="card"><h2>Anamnese</h2>${AN.some(([k]) => rec.anamnesis?.[k]?.trim()) ? AN.map(([k, l]) => bloco(l, rec.anamnesis?.[k])) : html`<p class="muted small">Ainda não preenchida.</p>`}</div>
      <div class="card"><h2>Prontuário</h2>${RF.some(([f]) => rec[f]?.trim()) ? RF.map(([f, l]) => bloco(l, rec[f])) : html`<p class="muted small">Sem registros.</p>`}</div>
      <div class="card"><h2>Evolução das sessões</h2>${r.evolucoes.length ? r.evolucoes.map(e => bloco(fDT(e.starts_at), e.text)) : html`<p class="muted small">Sem registros.</p>`}</div>` : ''}`;
}, { need: 'staff', nav: 'compartilhados' });

/* ---------- administração: aprova ou recusa, sem ver nome nem prontuário ---------- */
route('/master/compartilhamentos', async () => {
  const [l, cs] = await Promise.all([db.list('patient_shares', { order: 'created_at.desc', limit: 200 }), db.list('clinics', { select: 'id,doctor_name' })]), cn = id => cs.find(c => c.id === id)?.doctor_name || '—';
  const row = s => html`<div class="li mrow"><span class="grow"><span class="t">${cn(s.clinic_id)} → ${cn(s.to_clinic)}</span><span class="tiny muted">${s.patient_id ? 'Um paciente (código ' + s.patient_id.slice(0, 6) + ')' : 'Todos os pacientes atendidos'} · ${SH_SC[s.scope]} · ${fDT(s.created_at)}</span><span class="small">Motivo: ${s.reason}</span></span><span class="pill ${SH_ST[s.status][1]}">${s.status === 'pendente' ? 'pendente' : SH_ST[s.status][0]}</span>${s.status === 'pendente' ? html`<button class="btn sm primary" data-act="shOk" data-id="${s.id}">Aprovar</button><button class="btn sm" data-act="shNo" data-id="${s.id}">Recusar</button>` : s.status === 'aprovado' ? html`<button class="btn sm" data-act="shEnd" data-id="${s.id}">Encerrar</button>` : ''}</div>`;
  const pen = l.filter(s => s.status === 'pendente'), rest = l.filter(s => s.status !== 'pendente');
  return html`${admHead('#/master/compartilhamentos')}<div class="card"><h2>Esperando a sua decisão (${pen.length})</h2>${pen.length ? html`<div class="list">${pen.map(row)}</div>` : html`<p class="muted small">Nenhum pedido pendente.</p>`}</div>
    <div class="card"><h2>Histórico</h2>${rest.length ? html`<div class="list">${rest.map(row)}</div>` : html`<p class="muted small">Nada por aqui ainda.</p>`}</div>
    <p class="tiny muted">Sem a sua aprovação, um psicólogo não vê nada dos pacientes de outro. Por sigilo, o nome do paciente não aparece para a administração: em caso de dúvida, confirme o código com quem pediu.</p>`;
}, { need: 'master', nav: 'master' });
act('shOk', async el => { if (!await confirmBox('Aprovar este compartilhamento? O colega passa a ler na hora. Dá para encerrar quando quiser.', 'Aprovar')) return; await db.rpc('compartilhar_decidir', { p_id: el.dataset.id, p_ok: true }); toast('Aprovado.', 'ok'); router(); });
act('shNo', async el => { await db.rpc('compartilhar_decidir', { p_id: el.dataset.id, p_ok: false }); toast('Recusado.', 'ok'); router(); });
