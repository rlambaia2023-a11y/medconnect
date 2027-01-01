/* ===== PsiCuidar · configurações do consultório e painel master ===== */
async function refreshClinic() { S.clinic = await db.one('clinics', { eq: { id: S.clinic.id } }); applyBrand(S.clinic); Object.keys(PUB).forEach(k => delete PUB[k]); }
const PRESETS = [['#2F3F8F', '#7B68B5', 'PsiCuidar'], ['#1F5F8B', '#6C8FBF', 'Azul sereno'], ['#5B4B8A', '#9A7FB8', 'Lavanda'], ['#2F6B5E', '#6E9F7F', 'Sálvia'], ['#7A4E6D', '#B07A98', 'Malva'], ['#8A5A3C', '#B98A5E', 'Terra'], ['#374151', '#6B7A99', 'Grafite']];

/* ---------- marca e página ---------- */
route('/meu-consultorio', async () => {
  const c = S.clinic;
  return html`<div class="pagehead"><h1>Marca e página</h1><a class="btn" href="#/m/${c.slug}" target="_blank">${icon('ext')} Ver minha página</a></div>
    <div class="grid g2 collapse">
      <div class="card"><h2>Logomarca</h2><div class="brandprev">${c.logo_path ? html`<img src="${db.publicUrl(c.logo_path)}" alt="Logomarca">` : html`<span class="cmark big">${initials(c.doctor_name)}</span>`}</div>
        <div class="row"><button class="btn sm primary" data-act="upBrand" data-k="logo_path">${icon('up')} Enviar logomarca</button>${c.logo_path ? html`<button class="btn sm ghost2" data-act="rmBrand" data-k="logo_path">Remover</button>` : ''}</div><p class="tiny muted">PNG ou SVG com fundo transparente fica melhor. Aparece no topo do painel, da página e da área do paciente.</p></div>
      <div class="card"><h2>Foto do(a) psicólogo(a)</h2><div class="brandprev">${c.photo_path ? html`<img class="round" src="${db.publicUrl(c.photo_path)}" alt="Foto">` : html`<span class="docphoto ph">${initials(c.doctor_name)}</span>`}</div>
        <div class="row"><button class="btn sm primary" data-act="upBrand" data-k="photo_path">${icon('up')} Enviar foto</button>${c.photo_path ? html`<button class="btn sm ghost2" data-act="rmBrand" data-k="photo_path">Remover</button>` : ''}</div></div>
    </div>
    <div class="card"><h2>Cores</h2><div class="presets">${PRESETS.map(p => html`<button class="preset" data-act="preset" data-p="${p[0]}" data-a="${p[1]}" title="${p[2]}"><span style="background:${p[0]}"></span><span style="background:${p[1]}"></span></button>`)}</div>
      <form data-form="saveColors" class="row"><label class="fl">Cor principal<input type="color" name="color_primary" value="${c.color_primary}"></label><label class="fl">Cor de destaque<input type="color" name="color_accent" value="${c.color_accent}"></label><button class="btn primary">Salvar cores</button></form></div>
    <div class="card"><h2>Dados da página</h2><form data-form="saveClinic" class="grid g2 collapse">
      <label class="fl">Nome do consultório (aparece no topo)<input class="in" name="name" required value="${c.name}"></label>
      <label class="fl">Nome do(a) psicólogo(a)<input class="in" name="doctor_name" required value="${c.doctor_name}"></label>
      <label class="fl">CRP (para corrigir, fale com o suporte)<input class="in" value="${c.council || ''}" readonly></label>
      <label class="fl">Abordagem e público<input class="in" name="specialty" value="${c.specialty || ''}"></label>
      <label class="fl span2">Apresentação<textarea class="in" name="bio" rows="4" placeholder="Conte ao paciente como é o seu atendimento, sua formação e o que ele pode esperar.">${c.bio || ''}</textarea></label>
      <label class="fl">WhatsApp do consultório<input class="in" name="whatsapp" value="${fPhone(c.whatsapp)}"></label>
      <label class="fl">Instagram<input class="in" name="instagram" value="${c.instagram || ''}" placeholder="@seuperfil"></label>
      <label class="fl">E-mail de contato<input class="in" name="email" type="email" value="${c.email || ''}"></label>
      <label class="fl">Endereço do link<div class="slugin"><span class="tiny">${location.host}/#/m/</span><input class="in" name="slug" required pattern="[a-z0-9][a-z0-9\\-]{2,40}" value="${c.slug}"></div></label>
      <div class="formerr hidden span2"></div><button class="btn primary span2">Salvar</button></form></div>`;
}, { need: 'staff' });
act('upBrand', async el => {
  const f = await pickFile('image/png,image/jpeg,image/svg+xml,image/webp'); if (!checkFile(f, 5)) return;
  const path = `${S.clinic.id}/${el.dataset.k === 'logo_path' ? 'logo' : 'foto'}-${Date.now()}.${fileExt(f)}`;
  await db.upload('marcas', path, f);
  const old = S.clinic[el.dataset.k];
  await db.update('clinics', { id: S.clinic.id }, { [el.dataset.k]: path }); if (old) db.delFile('marcas', old);
  await refreshClinic(); toast('Imagem atualizada.', 'ok'); router();
});
act('rmBrand', async el => { const old = S.clinic[el.dataset.k]; await db.update('clinics', { id: S.clinic.id }, { [el.dataset.k]: null }); if (old) db.delFile('marcas', old); await refreshClinic(); router(); });
act('preset', el => { const f = document.querySelector('[data-form=saveColors]'); f.color_primary.value = el.dataset.p; f.color_accent.value = el.dataset.a; applyBrand({ color_primary: el.dataset.p, color_accent: el.dataset.a }); });
document.addEventListener('input', e => { const f = e.target.closest('[data-form=saveColors]'); if (f) applyBrand({ color_primary: f.color_primary.value, color_accent: f.color_accent.value }); });
onForm('saveColors', async d => { await db.update('clinics', { id: S.clinic.id }, { color_primary: d.color_primary, color_accent: d.color_accent }); await refreshClinic(); toast('Cores salvas.', 'ok'); router(); });
onForm('saveClinic', async d => {
  const slug = d.slug.trim().toLowerCase();
  if (slug !== S.clinic.slug) { const ex = await db.rpc('public_clinic', { p_slug: slug }); if (ex) throw new Error('Esse endereço já está em uso. Escolha outro.'); if (!await confirmBox('Mudar o endereço do link? O link antigo deixa de funcionar.', 'Mudar')) return; }
  const slugMudou = slug !== S.clinic.slug;
  await db.update('clinics', { id: S.clinic.id }, { name: d.name.trim(), doctor_name: d.doctor_name.trim(), specialty: d.specialty || null, bio: d.bio || null, whatsapp: onlyDigits(d.whatsapp) || null, instagram: d.instagram || null, email: d.email || null, slug });
  if (slugMudou) registrarAuditoria('link_gerado', { canal: 'endereco_alterado' });
  await refreshClinic(); toast('Página atualizada.', 'ok'); router();
});

/* ---------- sessões e valores ---------- */
route('/servicos', async () => {
  const list = await db.list('consult_types', { eq: { clinic_id: S.clinic.id }, order: 'sort,name' });
  return html`<div class="pagehead"><h1>Sessões e valores</h1><button class="btn primary" data-act="typeEdit">${icon('plus')} Novo tipo</button></div>
    <div class="card">${list.length ? html`<div class="list">${list.map(t => html`<div class="li"><span class="grow"><span class="t">${t.name}${t.active ? '' : ' (oculta)'}</span><span class="tiny muted">${t.duration_min} min · ${BRL(t.price)}${t.description ? ' · ' + t.description : ''}</span></span><button class="btn sm" data-act="typeEdit" data-id="${t.id}">${icon('edit')} Editar</button></div>`)}</div>` : html`<p class="muted">Cadastre ao menos um tipo de sessão para abrir a agenda.</p>`}</div>
    <p class="tiny muted">A duração define o intervalo entre os horários oferecidos. Valor zero = sessão sem pagamento antecipado.</p>`;
}, { need: 'staff' });
act('typeEdit', async el => {
  const t = el.dataset.id ? await db.one('consult_types', { eq: { id: el.dataset.id } }) : { name: '', duration_min: 50, price: 0, active: true, sort: 9 };
  modal(t.id ? 'Editar sessão' : 'Novo tipo de sessão', String(html`<form data-form="typeSave" class="stack"><input type="hidden" name="id" value="${t.id || ''}">
    <label class="fl">Nome<input class="in" name="name" required value="${t.name}" placeholder="Ex.: Psicoterapia individual"></label>
    <label class="fl">Descrição curta<input class="in" name="description" value="${t.description || ''}"></label>
    <div class="grid g3"><label class="fl">Duração (min)<input class="in" type="number" name="duration_min" min="10" max="240" step="5" required value="${t.duration_min}"></label><label class="fl">Valor (R$)<input class="in" name="price" required value="${Number(t.price).toFixed(2).replace('.', ',')}"></label><label class="fl">Ordem<input class="in" type="number" name="sort" value="${t.sort}"></label></div>
    <label class="chk"><input type="checkbox" name="active" ${t.active ? 'checked' : ''}> Disponível para agendamento</label>
    <div class="formerr hidden"></div><div class="row end">${t.id ? html`<button type="button" class="btn danger" data-act="typeDel" data-id="${t.id}">Excluir</button>` : ''}<button class="btn primary">Salvar</button></div></form>`));
});
onForm('typeSave', async d => {
  const row = { clinic_id: S.clinic.id, name: d.name.trim(), description: d.description || null, duration_min: +d.duration_min, price: Number(String(d.price).replace(/\./g, '').replace(',', '.')) || 0, sort: +d.sort || 0, active: !!d.active };
  if (d.id) await db.update('consult_types', { id: d.id }, row); else await db.insert('consult_types', row);
  closeModal(); toast('Salvo.', 'ok'); router();
});
act('typeDel', async el => { if (!await confirmBox('Excluir este tipo de sessão? As sessões já marcadas continuam.', 'Excluir', true)) return; await db.remove('consult_types', { id: el.dataset.id }); closeModal(); router(); });

/* ---------- horários ---------- */
route('/horarios', async () => {
  const [av, c] = [await db.list('availability', { eq: { clinic_id: S.clinic.id }, order: 'weekday,start_time' }), S.clinic];
  return html`<div class="pagehead"><h1>Horários de atendimento online</h1></div>
    <div class="card"><p class="small muted">Defina as faixas em que você atende. Os horários são oferecidos de acordo com a duração de cada sessão. Para férias ou um dia específico, use “Bloquear horário” na agenda.</p>
      ${[1, 2, 3, 4, 5, 6, 0].map(w => { const l = av.filter(a => a.weekday === w); return html`<div class="wrow"><b>${WD[w]}</b><div class="grow row">${l.map(a => html`<span class="chip">${a.start_time.slice(0, 5)}–${a.end_time.slice(0, 5)}<button class="x" data-act="avDel" data-id="${a.id}" aria-label="Remover">×</button></span>`)}${!l.length ? html`<span class="tiny muted">fechado</span>` : ''}</div><button class="btn sm" data-act="avAdd" data-w="${w}">${icon('plus')}</button></div>`; })}</div>
    <div class="card"><h2>Regras da agenda</h2><form data-form="saveAgendaRules" class="grid g2 collapse">
      <label class="fl">Antecedência mínima para agendar (horas)<input class="in" type="number" name="min_notice_hours" min="0" max="168" value="${c.min_notice_hours}"></label>
      <label class="fl">Agenda aberta até (dias à frente)<input class="in" type="number" name="max_days_ahead" min="1" max="180" value="${c.max_days_ahead}"></label>
      <button class="btn primary span2">Salvar</button></form></div>`;
}, { need: 'staff' });
act('avAdd', el => modal('Nova faixa · ' + WD[el.dataset.w], String(html`<form data-form="avSave" class="stack"><input type="hidden" name="w" value="${el.dataset.w}"><div class="grid g2"><label class="fl">Início<input class="in" type="time" name="s" required value="08:00"></label><label class="fl">Fim<input class="in" type="time" name="e" required value="12:00"></label></div><label class="chk"><input type="checkbox" name="all"> Aplicar de segunda a sexta</label><div class="formerr hidden"></div><button class="btn primary block">Adicionar</button></form>`)));
onForm('avSave', async d => { if (d.e <= d.s) throw new Error('O fim precisa ser depois do início.'); const ws = d.all ? [1, 2, 3, 4, 5] : [+d.w]; await db.insert('availability', ws.map(w => ({ clinic_id: S.clinic.id, weekday: w, start_time: d.s, end_time: d.e }))); closeModal(); router(); });
act('avDel', async el => { await db.remove('availability', { id: el.dataset.id }); router(); });
onForm('saveAgendaRules', async d => { await db.update('clinics', { id: S.clinic.id }, { min_notice_hours: +d.min_notice_hours, max_days_ahead: +d.max_days_ahead }); await refreshClinic(); toast('Salvo.', 'ok'); });

/* ---------- regras de pagamento ---------- */
route('/pagamentos', async () => {
  const c = S.clinic;
  return html`<div class="pagehead"><h1>Regras de pagamento</h1></div>
    <div class="card"><form data-form="savePay" class="stack">
      <label class="fl">Forma de cobrança antecipada<select class="in" name="pay_mode">${Object.entries(PAYMODE).map(([k, v]) => html`<option value="${k}" ${c.pay_mode === k ? 'selected' : ''}>${v}</option>`)}</select></label>
      <div class="grid g2 collapse"><label class="fl">Chave PIX<input class="in" name="pix_key" value="${c.pix_key || ''}" placeholder="CPF, CNPJ, e-mail, telefone ou aleatória"></label><label class="fl">Nome do favorecido<input class="in" name="pix_holder" value="${c.pix_holder || ''}"></label></div>
      <label class="fl">Instruções extras (opcional)<textarea class="in" name="pay_instructions" rows="2" placeholder="Ex.: aceitamos também cartão pelo link…">${c.pay_instructions || ''}</textarea></label>
      <div class="grid g3 collapse"><label class="fl">1ª parte (ou integral) até quantas horas antes<input class="in" type="number" name="first_due_hours" min="0" max="240" value="${c.first_due_hours}"></label><label class="fl">2ª parte até quantos minutos antes<input class="in" type="number" name="second_due_min" min="0" max="1440" value="${c.second_due_min}"></label><label class="fl">Cancelar sozinho quantos minutos antes<input class="in" type="number" name="auto_cancel_min" min="5" max="1440" value="${c.auto_cancel_min}"></label></div>
      <label class="chk"><input type="checkbox" name="auto_cancel" ${c.auto_cancel ? 'checked' : ''}> Cancelar automaticamente quando o paciente não anexar os comprovantes até o prazo</label>
      <div class="termo"><b>Como o paciente vê:</b><ul>${payRules(c, 300).map(r => html`<li>${r.replace(/R\$\s?300,00/g, 'valor da sessão')}</li>`)}</ul>${c.pay_mode === 'nenhum' ? html`<p>Sem cobrança antecipada: a sessão já nasce confirmada.</p>` : ''}</div>
      <div class="formerr hidden"></div><button class="btn primary">Salvar regras</button></form></div>
    <div class="card"><h2>Sala de vídeo reserva (opcional)</h2><p class="small muted">A sessão acontece na sala de vídeo do PsiCuidar. Se quiser, cadastre um link fixo seu (Google Meet, Zoom) como plano B: ele aparece na sala para você e o paciente.</p>
      <form data-form="saveExt" class="row"><input class="in grow" name="external_room_url" type="url" value="${c.external_room_url || ''}" placeholder="https://meet.google.com/abc-defg-hij"><button class="btn">Salvar</button></form></div>`;
}, { need: 'staff' });
onForm('savePay', async d => {
  if (d.pay_mode !== 'nenhum' && !d.pix_key.trim() && !d.pay_instructions.trim()) throw new Error('Informe a chave PIX ou as instruções de pagamento.');
  await db.update('clinics', { id: S.clinic.id }, { pay_mode: d.pay_mode, pix_key: d.pix_key.trim() || null, pix_holder: d.pix_holder.trim() || null, pay_instructions: d.pay_instructions.trim() || null, first_due_hours: +d.first_due_hours, second_due_min: +d.second_due_min, auto_cancel_min: +d.auto_cancel_min, auto_cancel: !!d.auto_cancel });
  await refreshClinic(); toast('Regras salvas. Valem para os próximos agendamentos.', 'ok'); router();
});
onForm('saveExt', async d => { const u = d.external_room_url.trim(); if (u && !/^https:\/\//.test(u)) throw new Error('O link precisa começar com https://'); await db.update('clinics', { id: S.clinic.id }, { external_room_url: u || null }); await refreshClinic(); toast('Salvo.', 'ok'); });

/* ---------- contrato terapêutico ---------- */
route('/contrato', async () => {
  const c = S.clinic;
  return html`<div class="pagehead"><h1>Contrato terapêutico</h1></div>
    <div class="card"><p class="small muted">O paciente lê e aceita este texto antes da primeira sessão, e o sistema guarda a data e a versão aceita. A Resolução CFP nº 9/2024 pede que o contrato traga as características do trabalho, direitos e deveres, os recursos usados para garantir o sigilo e o foro. Revise o modelo e deixe com a sua cara.</p>
    <form data-form="saveContract" class="stack"><textarea class="in contract" name="contract_text" rows="22" required>${c.contract_text}</textarea>
      <p class="tiny muted"><code>{{psicologo}}</code> e <code>{{crp}}</code> são trocados pelo seu nome e CRP. Se você mudar o texto, cada paciente aceita de novo antes da próxima sessão.</p>
      <div class="formerr hidden"></div><button class="btn primary">Salvar contrato</button></form></div>`;
}, { need: 'staff' });
onForm('saveContract', async d => { if (d.contract_text.trim().length < 200) throw new Error('O contrato está muito curto.'); await db.update('clinics', { id: S.clinic.id }, { contract_text: d.contract_text.trim(), contract_reviewed_at: new Date().toISOString() }); await refreshClinic(); toast('Contrato salvo.', 'ok'); router(); });

/* ---------- painel master: contas e aprovação, nunca conteúdo clínico ---------- */
const CADASTRO_CFP = 'https://cadastro.cfp.org.br/';
route('/master', async (_, q) => {
  const [clinics, counts] = await Promise.all([db.list('clinics', { order: 'created_at.desc' }), db.rpc('master_counts').catch(() => [])]);
  const cnt = id => counts.find(x => x.clinic_id === id) || { total: 0, done: 0 };
  const f = q.get('f') || 'todos', sit = c => c.approval !== 'aprovado' ? c.approval : c.plan_status;
  const shown = clinics.filter(c => f === 'todos' || sit(c) === f), n = s => clinics.filter(c => sit(c) === s).length;
  const P = { pendente: ['aguardando aprovação', 'warn'], recusado: ['recusado', 'bad'], ativo: ['ativo', 'ok'], suspenso: ['suspenso', 'bad'] };
  return html`<div class="pagehead"><h1>Painel master</h1><a class="btn" href="#/auditoria">${icon('shield')} Auditoria e Uso</a></div>
    <div class="grid g4" style="margin-bottom:14px"><div class="card kpi"><div class="l">Psicólogos</div><div class="v">${clinics.length}</div></div><div class="card kpi"><div class="l">Aguardando aprovação</div><div class="v">${n('pendente')}</div></div><div class="card kpi"><div class="l">Ativos</div><div class="v">${n('ativo')}</div></div><div class="card kpi"><div class="l">Suspensos</div><div class="v">${n('suspenso')}</div></div></div>
    <div class="card"><div class="seg">${[['todos', 'Todos'], ['pendente', 'Pendentes'], ['ativo', 'Ativos'], ['suspenso', 'Suspensos'], ['recusado', 'Recusados']].map(([k, l]) => html`<a class="${f === k ? 'on' : ''}" href="#/master?f=${k}">${l}</a>`)}</div>
      ${shown.length ? html`<div class="list">${shown.map(c => { const s = P[sit(c)], x = cnt(c.id); return html`<div class="li mrow"><span class="cmark sm" style="background:${c.color_primary}">${initials(c.doctor_name)}</span><span class="grow"><span class="t">${c.doctor_name}</span><span class="tiny muted">${c.council || 'CRP a preencher'} · ${c.specialty || 'abordagem não informada'}</span><span class="tiny muted">${c.email || ''} · ${fPhone(c.whatsapp)} · criado em ${fDate(c.created_at)} · ${x.total} sessões (${x.done} finalizadas)${c.master_notes ? ' · ' + c.master_notes : ''}</span></span>
        <span class="pill ${s[1]}">${s[0]}</span>${c.approval !== 'aprovado' ? html`<a class="btn sm" href="${CADASTRO_CFP}" target="_blank" rel="noopener">${icon('ext')} Conferir CRP</a><button class="btn sm primary" data-act="mApprove" data-id="${c.id}">Aprovar</button>` : html`<a class="btn sm" href="#/m/${c.slug}" target="_blank">Página</a>`}${c.approval === 'pendente' ? html`<button class="btn sm" data-act="mReject" data-id="${c.id}">Recusar</button>` : ''}<button class="btn sm" data-act="mEdit" data-id="${c.id}">Gerenciar</button></div>`; })}</div>` : html`<p class="muted">Ninguém neste filtro.</p>`}</div>
    <p class="tiny muted">O master cuida das contas: aprova, suspende e redefine senha de psicólogo. Prontuário, anotações, documentos e dados de pacientes ficam fora do seu alcance, por causa do sigilo profissional. A regra está no banco de dados, não só na tela.</p>`;
}, { need: 'master' });
/* o administrador registra o CRP de cada psicólogo(a); sem CRP válido ninguém é aprovado (o banco também confere) */
function crpOf(v) { const c = String(v || '').replace(/\s+/g, '').toUpperCase().replace(/^CRP/, ''); if (!/^\d{2}\/\d{3,6}$/.test(c)) throw new Error('Informe o CRP com a região e o número, por exemplo 03/12345.'); return 'CRP ' + c; }
act('mApprove', async el => {
  const c = await db.one('clinics', { eq: { id: el.dataset.id } });
  modal('Aprovar ' + c.doctor_name, String(html`<form data-form="mApproveSave" class="stack"><input type="hidden" name="id" value="${c.id}">
    <label class="fl">CRP<input class="in" name="council" required placeholder="03/12345" value="${(c.council || '').replace(/^CRP\s*/, '')}"></label>
    <p class="small muted">Confira o nome e se o registro está ativo no <a href="${CADASTRO_CFP}" target="_blank" rel="noopener">cadastro do CFP</a>. O número aparece na página, no contrato e nos documentos.</p>
    <div class="formerr hidden"></div><button class="btn primary block">Salvar CRP e aprovar</button></form>`));
});
onForm('mApproveSave', async d => { await db.update('clinics', { id: d.id }, { council: crpOf(d.council), approval: 'aprovado', plan_status: 'ativo' }); closeModal(); toast('Aprovado. O(a) psicólogo(a) já pode entrar.', 'ok'); router(); });
act('mReject', async el => {
  const c = await db.one('clinics', { eq: { id: el.dataset.id } });
  if (!await confirmBox(`Recusar o cadastro de ${c.doctor_name}? Dá para aprovar depois, se mudar de ideia.`, 'Recusar', true)) return;
  await db.update('clinics', { id: c.id }, { approval: 'recusado' }); toast('Cadastro recusado.', 'ok'); router();
});
act('mEdit', async el => {
  const c = await db.one('clinics', { eq: { id: el.dataset.id } });
  modal('Gerenciar · ' + c.doctor_name, String(html`<form data-form="mSave" class="stack"><input type="hidden" name="id" value="${c.id}">
    <div class="grid g2"><label class="fl">Cadastro<select class="in" name="approval">${[['pendente', 'Aguardando aprovação'], ['aprovado', 'Aprovado'], ['recusado', 'Recusado']].map(([v, l]) => html`<option value="${v}" ${c.approval === v ? 'selected' : ''}>${l}</option>`)}</select></label>
    <label class="fl">Situação<select class="in" name="plan_status">${['ativo', 'suspenso'].map(s => html`<option ${c.plan_status === s ? 'selected' : ''}>${s}</option>`)}</select></label></div>
    <label class="fl">CRP<input class="in" name="council" placeholder="03/12345" value="${(c.council || '').replace(/^CRP\s*/, '')}"></label>
    <label class="fl">Anotações internas<textarea class="in" name="master_notes" rows="2">${c.master_notes || ''}</textarea></label>
    <div class="formerr hidden"></div><button class="btn primary block">Salvar</button></form>
    <hr><button class="btn block" data-act="mPw" data-id="${c.id}">${icon('lock')} Redefinir senha</button>`));
});
onForm('mSave', async d => { await db.update('clinics', { id: d.id }, { approval: d.approval, plan_status: d.plan_status, council: d.council.trim() || d.approval === 'aprovado' ? crpOf(d.council) : null, master_notes: d.master_notes || null }); closeModal(); toast('Salvo.', 'ok'); router(); });
act('mPw', async el => { const pw = await askText('Nova senha do(a) psicólogo(a)', 'Nova senha (mín. 8)', { value: 'Psi' + Math.random().toString(36).slice(2, 8) + '!', ok: 'Definir' }); if (!pw) return; await db.fn('conta', { action: 'definir_senha', clinic_id: el.dataset.id, password: pw }); modal('Senha definida', `<p>Nova senha: <code>${esc(pw)}</code></p><p class="small muted">Envie ao(à) psicólogo(a) por um canal seguro.</p>`); });

