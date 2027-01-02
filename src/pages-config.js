/* ===== PsiCuidar · configurações do consultório e painel master ===== */
async function refreshClinic() { S.clinic = await db.one('clinics', { eq: { id: S.clinic.id } }); applyBrand(S.clinic); Object.keys(PUB).forEach(k => delete PUB[k]); }
const PRESETS = [['#2F3F8F', '#7B68B5', 'Padrão'], ['#1F5F8B', '#6C8FBF', 'Azul sereno'], ['#5B4B8A', '#9A7FB8', 'Lavanda'], ['#2F6B5E', '#6E9F7F', 'Sálvia'], ['#7A4E6D', '#B07A98', 'Malva'], ['#8A5A3C', '#B98A5E', 'Terra'], ['#374151', '#6B7A99', 'Grafite']];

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
      <div class="formerr hidden span2"></div><button class="btn primary span2">Salvar</button></form></div>
    ${segCard()}${offCard()}`;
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
    <div class="card"><h2>${icon('video')} Onde a sessão acontece</h2>
      <form data-form="saveExt" class="stack">
        <label class="fl">Sala usada nas sessões<select class="in" name="video_mode"><option value="sistema" ${c.video_mode !== 'meet' ? 'selected' : ''}>Sala de vídeo do sistema</option><option value="meet" ${c.video_mode === 'meet' ? 'selected' : ''}>Google Meet, com link fixo</option></select></label>
        <label class="fl">Link fixo do Google Meet<input class="in" name="external_room_url" type="url" value="${c.external_room_url || ''}" placeholder="https://meet.google.com/abc-defg-hij"></label>
        <p class="small muted">Com a sala do sistema, o link fica como reserva, para quando a conexão falhar. Pode ser também de outro serviço, como o Zoom.</p>
        <div class="termo"><b>Antes de usar o Meet</b><ul><li>Crie o link na conta Google de quem vai atender: é essa conta que autoriza a entrada.</li><li>O link é o mesmo para todos os pacientes. Só deixe entrar quem é daquele horário, para ninguém cair na sessão de outra pessoa.</li><li>Não grave a sessão nem ligue a transcrição.</li><li>Ajuste o item “Sigilo e tecnologia” do <a href="#/contrato">contrato</a>, que fala da sala do sistema.</li></ul></div>
        <div class="formerr hidden"></div>
        <div class="row"><button class="btn primary">Salvar sala</button><a class="btn" target="_blank" rel="noopener" href="https://meet.google.com/landing">Criar link no Meet</a>${c.external_room_url ? html`<a class="btn" target="_blank" rel="noopener" href="${c.external_room_url}">Testar o link salvo</a>` : ''}</div></form></div>`;
}, { need: 'staff' });
onForm('savePay', async d => {
  if (d.pay_mode !== 'nenhum' && !d.pix_key.trim() && !d.pay_instructions.trim()) throw new Error('Informe a chave PIX ou as instruções de pagamento.');
  await db.update('clinics', { id: S.clinic.id }, { pay_mode: d.pay_mode, pix_key: d.pix_key.trim() || null, pix_holder: d.pix_holder.trim() || null, pay_instructions: d.pay_instructions.trim() || null, first_due_hours: +d.first_due_hours, second_due_min: +d.second_due_min, auto_cancel_min: +d.auto_cancel_min, auto_cancel: !!d.auto_cancel });
  await refreshClinic(); toast('Regras salvas. Valem para os próximos agendamentos.', 'ok'); router();
});
onForm('saveExt', async d => { let u = d.external_room_url.trim();
  if (/^(https?:\/\/)?meet\.google\.com\//i.test(u)) { const m = u.toLowerCase().match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})(?=$|[/?#])/); if (!m) throw new Error('O link do Meet está incompleto. Ele termina com letras assim: abc-defg-hij.'); u = 'https://meet.google.com/' + m[1]; }
  if (u && !/^https:\/\//.test(u)) throw new Error('O link precisa começar com https://');
  if (d.video_mode === 'meet' && !/^https:\/\/meet\.google\.com\//.test(u)) throw new Error('Para atender pelo Meet, cole o link fixo do Google Meet.');
  await db.update('clinics', { id: S.clinic.id }, { video_mode: d.video_mode, external_room_url: u || null }); await refreshClinic(); toast(d.video_mode === 'meet' ? 'Salvo. As sessões agora são pelo Google Meet.' : 'Salvo.', 'ok'); router(); });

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

/* ---------- administração (master): psicólogos, identidade, textos, acessos. Nunca conteúdo clínico ---------- */
const CADASTRO_CFP = 'https://cadastro.cfp.org.br/';
const ADM_ABAS = [['#/master', 'Psicólogos'], ['#/master/paciente-novo', 'Cadastrar paciente'], ['#/master/identidade', 'Identidade e cores'], ['#/master/textos', 'Textos e rodapé'], ['#/master/compartilhamentos', 'Compartilhamentos'], ['#/auditoria', 'Quem entrou'], ['#/master/alteracoes', 'Alterações'], ['#/master/conta', 'Minha conta']];
const admHead = (on, extra = '') => html`<div class="pagehead"><h1>Administração</h1>${extra}</div><nav class="seg tabs" aria-label="Administração">${ADM_ABAS.map(([h, l]) => html`<a class="${h === on ? 'on' : ''}" href="${h}">${l}</a>`)}</nav>`;
const PSI_SIT = { pendente: ['aguardando aprovação', 'warn'], recusado: ['recusado', 'bad'], ativo: ['ativo', 'ok'], suspenso: ['suspenso', 'bad'] };
const psiSit = c => c.approval !== 'aprovado' ? c.approval : c.plan_status;
route('/master', async (_, q) => {
  const [clinics, counts, pcs] = await Promise.all([db.list('clinics', { order: 'created_at.desc' }), db.rpc('master_counts').catch(() => []), db.rpc('master_pacientes').catch(() => [])]), npac = id => Number(pcs.find(x => x.clinic_id === id)?.total || 0);
  const cnt = id => counts.find(x => x.clinic_id === id) || { total: 0, done: 0 }, f = q.get('f') || 'todos';
  const shown = clinics.filter(c => f === 'todos' || psiSit(c) === f), n = s => clinics.filter(c => psiSit(c) === s).length;
  return html`${admHead('#/master', html`<div class="row"><a class="btn" href="#/master/paciente-novo">${icon('user')} Cadastrar paciente</a><button class="btn primary" data-act="mNew">${icon('plus')} Cadastrar psicólogo(a)</button></div>`)}
    <div class="grid g4" style="margin-bottom:14px"><div class="card kpi"><div class="l">Psicólogos</div><div class="v">${clinics.length}</div></div><div class="card kpi"><div class="l">Aguardando aprovação</div><div class="v">${n('pendente')}</div></div><div class="card kpi"><div class="l">Ativos</div><div class="v">${n('ativo')}</div></div><div class="card kpi"><div class="l">Suspensos</div><div class="v">${n('suspenso')}</div></div></div>
    <div class="card"><div class="seg">${[['todos', 'Todos'], ['pendente', 'Pendentes'], ['ativo', 'Ativos'], ['suspenso', 'Suspensos'], ['recusado', 'Recusados']].map(([k, l]) => html`<a class="${f === k ? 'on' : ''}" href="#/master?f=${k}">${l}</a>`)}</div>
      ${shown.length ? html`<div class="list">${shown.map(c => { const s = PSI_SIT[psiSit(c)], x = cnt(c.id); return html`<div class="li mrow"><span class="cmark sm" style="background:${c.color_primary}">${initials(c.doctor_name)}</span><span class="grow"><span class="t">${c.doctor_name}</span><span class="tiny muted">${c.council || 'CRP a preencher'} · ${c.specialty || 'abordagem não informada'}</span><span class="tiny muted">${c.email || ''} · ${fPhone(c.whatsapp)} · criado em ${fDate(c.created_at)} · ${npac(c.id)} ${npac(c.id) === 1 ? 'paciente' : 'pacientes'} · ${x.total} sessões (${x.done} finalizadas)${c.master_notes ? ' · ' + c.master_notes : ''}</span></span>
        <span class="pill ${s[1]}">${s[0]}</span>${c.approval !== 'aprovado' ? html`<button class="btn sm primary" data-act="mApprove" data-id="${c.id}">Aprovar</button>` : html`<a class="btn sm" href="#/m/${c.slug}" target="_blank">Página</a>`}${c.approval === 'pendente' ? html`<button class="btn sm" data-act="mReject" data-id="${c.id}">Recusar</button>` : ''}<a class="btn sm" href="#/master/psicologo/${c.id}">${icon('edit')} Editar</a></div>`; })}</div>` : html`<p class="muted">Ninguém neste filtro.</p>`}</div>
    <p class="tiny muted">A administração cuida das contas e da aparência do sistema. Prontuário, anotações, documentos e dados de pacientes ficam fora do alcance dela, por causa do sigilo profissional.</p>`;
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

/* ---------- editar psicólogo(a) ---------- */
route('/master/psicologo/:id', async ({ id }) => {
  const c = await db.one('clinics', { eq: { id } }); if (!c) return html`<div class="card">Cadastro não encontrado.</div>`;
  const m = await db.one('clinic_members', { eq: { clinic_id: id, user_id: c.owner_id } }), s = PSI_SIT[psiSit(c)];
  return html`<div class="pagehead"><div class="row"><a class="iconbtn" href="#/master" aria-label="Voltar">${icon('back')}</a><div><h1>${c.doctor_name}</h1><span class="pill ${s[1]}">${s[0]}</span></div></div><a class="btn" href="#/m/${c.slug}" target="_blank">${icon('ext')} Ver página</a></div>
    <div class="card"><h2>Dados</h2><form data-form="mSave" class="grid g2 collapse"><input type="hidden" name="id" value="${c.id}">
      <label class="fl">Nome do(a) psicólogo(a)<input class="in" name="doctor_name" required minlength="5" value="${c.doctor_name}"></label>
      <label class="fl">Nome da clínica ou consultório<input class="in" name="name" required value="${c.name}"></label>
      <label class="fl">CRP<input class="in" name="council" placeholder="03/12345" value="${(c.council || '').replace(/^CRP\s*/, '')}"></label>
      <label class="fl">Abordagem e público<input class="in" name="specialty" value="${c.specialty || ''}"></label>
      <label class="fl">WhatsApp<input class="in" name="whatsapp" inputmode="tel" value="${fPhone(c.whatsapp)}"></label>
      <label class="fl">E-mail de contato (aparece na página)<input class="in" type="email" name="email" value="${c.email || ''}"></label>
      <label class="fl">Cadastro<select class="in" name="approval">${[['pendente', 'Aguardando aprovação'], ['aprovado', 'Aprovado'], ['recusado', 'Recusado']].map(([v, l]) => html`<option value="${v}" ${c.approval === v ? 'selected' : ''}>${l}</option>`)}</select></label>
      <label class="fl">Situação<select class="in" name="plan_status">${['ativo', 'suspenso'].map(x => html`<option ${c.plan_status === x ? 'selected' : ''}>${x}</option>`)}</select></label>
      <label class="fl span2">Anotações internas (só a administração vê)<textarea class="in" name="master_notes" rows="2">${c.master_notes || ''}</textarea></label>
      <p class="tiny muted span2"><a href="${CADASTRO_CFP}" target="_blank" rel="noopener">Conferir o CRP no cadastro do CFP</a></p>
      <div class="formerr hidden span2"></div><button class="btn primary span2">Salvar dados</button></form></div>
    <div class="grid g2 collapse">
      <div class="card"><h2>Logomarca</h2><div class="brandprev">${c.logo_path ? html`<img src="${db.publicUrl(c.logo_path)}" alt="Logomarca">` : html`<span class="cmark big" style="background:${c.color_primary}">${initials(c.doctor_name)}</span>`}</div><div class="row"><button class="btn sm" data-act="mLogo" data-id="${c.id}">${icon('up')} Enviar logomarca</button>${c.logo_path ? html`<button class="btn sm ghost2" data-act="mLogoRm" data-id="${c.id}">Remover</button>` : ''}</div></div>
      <div class="card"><h2>Cores</h2><div class="presets">${PRESETS.map(p => html`<button class="preset" data-act="mPreset" data-p="${p[0]}" data-a="${p[1]}" title="${p[2]}"><span style="background:${p[0]}"></span><span style="background:${p[1]}"></span></button>`)}</div>
        <form data-form="mColors" class="row"><input type="hidden" name="id" value="${c.id}"><label class="fl">Principal<input type="color" name="color_primary" value="${c.color_primary}"></label><label class="fl">Destaque<input type="color" name="color_accent" value="${c.color_accent}"></label><button class="btn primary">Salvar cores</button></form></div></div>
    <div class="card"><h2>Acesso</h2><p>E-mail de entrada: <b>${m?.email || 'não encontrado'}</b></p><div class="row"><button class="btn" data-act="mMail" data-id="${c.id}" data-mail="${m?.email || ''}">${icon('edit')} Trocar e-mail de entrada</button><button class="btn" data-act="mPw" data-id="${c.id}">${icon('lock')} Redefinir senha</button><button class="btn danger" data-act="mDel" data-id="${c.id}" data-nome="${c.doctor_name}">Excluir cadastro</button></div>
      <p class="tiny muted">Só dá para excluir quem ainda não tem paciente, porque o prontuário precisa ser guardado pelo prazo legal. Para os outros, use “suspenso”.</p></div>`;
}, { need: 'master', nav: 'master' });
onForm('mSave', async d => { await db.update('clinics', { id: d.id }, { doctor_name: d.doctor_name.trim(), name: d.name.trim(), specialty: d.specialty.trim() || null, whatsapp: onlyDigits(d.whatsapp) || null, email: d.email.trim().toLowerCase() || null, approval: d.approval, plan_status: d.plan_status, council: d.council.trim() || d.approval === 'aprovado' ? crpOf(d.council) : null, master_notes: d.master_notes.trim() || null }); toast('Dados salvos.', 'ok'); router(); });
onForm('mColors', async d => { await db.update('clinics', { id: d.id }, { color_primary: d.color_primary, color_accent: d.color_accent }); toast('Cores salvas.', 'ok'); router(); });
act('mPreset', el => { const f = document.querySelector('[data-form=mColors],[data-form=sysSave]'); f.color_primary.value = el.dataset.p; f.color_accent.value = el.dataset.a; f.dispatchEvent(new Event('input', { bubbles: true })); });
act('mLogo', async el => { const f = await pickFile('image/png,image/jpeg,image/svg+xml,image/webp'); if (!checkFile(f, 5)) return; const c = await db.one('clinics', { eq: { id: el.dataset.id } }), path = `${c.id}/logo-${Date.now()}.${fileExt(f)}`; await db.upload('marcas', path, f); await db.update('clinics', { id: c.id }, { logo_path: path }); if (c.logo_path) db.delFile('marcas', c.logo_path); toast('Logomarca atualizada.', 'ok'); router(); });
act('mLogoRm', async el => { const c = await db.one('clinics', { eq: { id: el.dataset.id } }); await db.update('clinics', { id: c.id }, { logo_path: null }); db.delFile('marcas', c.logo_path); router(); });
const novaSenha = () => { const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'; return [...crypto.getRandomValues(new Uint32Array(12))].map(n => a[n % a.length]).join(''); };
const senhaModal = (t, mail, pw) => modal(t, String(html`<p>E-mail: <b>${mail}</b></p><p>Senha provisória: <code>${pw}</code></p><p class="small muted">Anote agora: ela não aparece de novo. Envie por um canal seguro e peça para trocar em “Marca e página”.</p><button class="btn" data-act="copy" data-text="${pw}">${icon('copy')} Copiar senha</button>`));
act('mPw', async el => { if (!await confirmBox('Gerar uma senha nova? A atual deixa de funcionar.', 'Gerar senha')) return; const pw = novaSenha(), c = await db.one('clinics', { eq: { id: el.dataset.id } }), m = await db.one('clinic_members', { eq: { clinic_id: c.id, user_id: c.owner_id } }); await db.fn('conta', { action: 'definir_senha', clinic_id: c.id, password: pw }); senhaModal('Senha redefinida', m?.email || c.email, pw); });
act('mMail', el => { modal('Trocar e-mail de entrada', String(html`<form data-form="mMailSave" class="stack"><input type="hidden" name="clinic_id" value="${el.dataset.id}"><p class="small muted">Atual: ${el.dataset.mail}. A senha continua a mesma.</p><label class="fl">Novo e-mail<input class="in" type="email" name="email" required></label><div class="formerr hidden"></div><button class="btn primary block">Trocar e-mail</button></form>`)); });
onForm('mMailSave', async d => { await db.fn('conta', { action: 'master_email', ...d }); closeModal(); toast('E-mail trocado. Avise o(a) psicólogo(a).', 'ok'); router(); });
act('mDel', async el => { if (!await confirmBox(`Excluir o cadastro de ${el.dataset.nome}? O acesso e a página são apagados e não dá para desfazer.`, 'Excluir de vez', true)) return; await db.fn('conta', { action: 'master_excluir', clinic_id: el.dataset.id }); toast('Cadastro excluído.', 'ok'); go('#/master'); });
act('mNew', () => { modal('Cadastrar psicólogo(a)', String(html`<form data-form="mNewSave" class="grid g2 collapse">
  <label class="fl">Nome completo<input class="in" name="doctor_name" required minlength="5"></label><label class="fl">CRP<input class="in" name="council" required placeholder="03/12345"></label>
  <label class="fl">Nome da clínica (opcional)<input class="in" name="clinic_name"></label><label class="fl">Abordagem (opcional)<input class="in" name="specialty"></label>
  <label class="fl">WhatsApp<input class="in" name="whatsapp" inputmode="tel"></label><label class="fl">E-mail de entrada<input class="in" type="email" name="email" required></label>
  <p class="tiny muted span2">O cadastro já entra aprovado. O sistema gera uma senha provisória para você enviar.</p><div class="formerr hidden span2"></div><button class="btn primary span2">Cadastrar</button></form>`), { wide: true }); });
onForm('mNewSave', async d => { const pw = novaSenha(); await db.fn('conta', { action: 'master_criar', ...d, council: crpOf(d.council), password: pw }); closeModal(); await router(); senhaModal('Psicólogo(a) cadastrado(a)', d.email.trim().toLowerCase(), pw); });

/* ---------- identidade e textos do sistema ---------- */
const sysRow = () => db.one('platform_settings', { eq: { id: 1 } });
const contraste = h => { const l = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return 1.05 / (.2126 * l[0] + .7152 * l[1] + .0722 * l[2] + .05); };
const sysPreview = s => html`<div class="sysprev" style="--brand:${s.color_primary};--accent:${s.color_accent};--navy:${shade(s.color_primary, -0.32)}"><div class="sp-top">${sysLogo('brandlogo', s)}<span class="sp"></span><span class="btn sm">Entrar</span></div><div class="sp-hero"><b>${s.hero_title}</b><p>${s.hero_text}</p><span class="btn primary sm">Criar meu consultório</span> <span class="btn sm accent">Destaque</span></div><div class="foot">${sysFooter(s)}</div></div>
  ${contraste(s.color_primary) < 4.5 || contraste(s.color_accent) < 3 ? html`<p class="warnbox small">As letras brancas ficam difíceis de ler nessa cor. Prefira um tom mais escuro.</p>` : ''}`;
const sysFromForm = f => { const o = { ...S.sysDraft }; for (const e of f.elements) if (e.name) o[e.name] = e.type === 'checkbox' ? e.checked : e.value; return o; };
document.addEventListener('input', e => { const f = e.target.closest?.('[data-form=sysSave]'); if (f) document.getElementById('sysPrev').innerHTML = String(sysPreview(sysFromForm(f))); });
const sysPage = (aba, fields) => async () => {
  const s = S.sysDraft = await sysRow();
  return html`${admHead('#/master/' + aba)}<div class="grid g2 collapse admgrid"><div class="card"><form data-form="sysSave" class="stack">${fields(s)}<div class="formerr hidden"></div><div class="row"><button class="btn primary">Salvar</button><button type="button" class="btn" data-act="sysReset" data-aba="${aba}">Voltar ao padrão</button></div></form></div>
    <div class="card"><h2>Como vai ficar</h2><div id="sysPrev">${sysPreview(s)}</div><p class="tiny muted">Depois de salvar, as páginas já abertas mostram a mudança ao recarregar.</p></div></div>`;
};
const sysImg = (s, k, l, h) => html`<div class="sysimg"><b class="small">${l}</b><div class="brandprev">${s[k] ? html`<img src="${db.publicUrl(s[k])}" alt="">` : k === 'icon_path' ? html`<img src="/icon.svg" alt="">` : sysLogo('brandlogo', s)}</div><div class="row"><button type="button" class="btn sm" data-act="sysUp" data-k="${k}">${icon('up')} Enviar</button>${s[k] ? html`<button type="button" class="btn sm ghost2" data-act="sysRm" data-k="${k}">Remover</button>` : ''}</div><p class="tiny muted">${h}</p></div>`;
route('/master/identidade', sysPage('identidade', s => html`<h2>Identidade do sistema</h2>
  <label class="fl">Nome do sistema ou da clínica<input class="in" name="system_name" required minlength="2" maxlength="40" value="${s.system_name}"></label>
  <label class="fl">Slogan<input class="in" name="slogan" maxlength="120" value="${s.slogan}"></label>
  <label class="fl">E-mail de contato e suporte<input class="in" type="email" name="contact_email" required maxlength="120" value="${s.contact_email}"></label>
  <label class="fl">WhatsApp de suporte (opcional)<input class="in" name="support_whatsapp" inputmode="tel" value="${fPhone(s.support_whatsapp)}"></label>
  <h3 class="sub">Cores</h3><div class="presets">${PRESETS.map(p => html`<button type="button" class="preset" data-act="mPreset" data-p="${p[0]}" data-a="${p[1]}" title="${p[2]}"><span style="background:${p[0]}"></span><span style="background:${p[1]}"></span></button>`)}</div>
  <div class="row"><label class="fl">Cor principal<input type="color" name="color_primary" value="${s.color_primary}"></label><label class="fl">Cor de destaque<input type="color" name="color_accent" value="${s.color_accent}"></label></div>
  <p class="tiny muted">Os consultórios que usam as cores padrão mudam junto. Quem escolheu cores próprias continua com elas.</p>
  <h3 class="sub">Imagens</h3><div class="grid g2">${sysImg(s, 'logo_path', 'Logomarca', 'PNG ou SVG com fundo transparente, até 2 MB.')}${sysImg(s, 'icon_path', 'Ícone', 'Quadrado. Aparece na aba do navegador.')}</div>`), { need: 'master', nav: 'master' });
route('/master/textos', sysPage('textos', s => html`<h2>Página inicial</h2>
  <label class="fl">Frase principal<textarea class="in" name="hero_title" rows="2" required minlength="5" maxlength="120">${s.hero_title}</textarea></label>
  <label class="fl">Texto de apoio<textarea class="in" name="hero_text" rows="3" maxlength="300">${s.hero_text}</textarea></label>
  <h2>Rodapé</h2>
  <label class="fl">Criação<input class="in" name="footer_creation" maxlength="160" value="${s.footer_creation}"></label>
  <label class="fl">Ideia<input class="in" name="footer_idea" maxlength="160" value="${s.footer_idea}"></label>
  <label class="fl">Texto livre (opcional)<input class="in" name="footer_text" maxlength="200" value="${s.footer_text}"></label>
  <div class="stack tight">${[['show_slogan', 'Mostrar o slogan'], ['show_creation', 'Mostrar a criação'], ['show_idea', 'Mostrar a ideia'], ['show_contact', 'Mostrar e-mail e WhatsApp de contato']].map(([k, l]) => html`<label class="chk"><input type="checkbox" name="${k}" ${s[k] ? 'checked' : ''}> ${l}</label>`)}</div>
  <p class="tiny muted">Os links de Privacidade e Termos e os telefones 188 e 192 ficam sempre visíveis.</p>`), { need: 'master', nav: 'master' });
async function sysApply(patch) { const r = await db.update('platform_settings', { id: 1 }, patch); if (!r) throw new Error('Não foi possível salvar.'); Object.assign(SYS, r); if (S.member) await refreshClinic(); else applyBrand(null); sysHead(); return r; }
function sysHead() { document.title = SYS.system_name + (SYS.slogan ? ' · ' + SYS.slogan : ''); document.querySelector('link[rel=icon]')?.setAttribute('href', sysIcon()); }
document.addEventListener('submit', e => { if (e.target.dataset?.form === 'sysSave') S.sysForm = sysFromForm(e.target); }, true);
onForm('sysSave', async () => {
  const f = { ...S.sysForm }; for (const k of ['id', 'updated_at', 'logo_path', 'icon_path']) delete f[k];
  for (const k in f) if (typeof f[k] === 'string') f[k] = f[k].trim();
  f.support_whatsapp = onlyDigits(f.support_whatsapp) || null; if (f.support_whatsapp && (f.support_whatsapp.length < 10 || f.support_whatsapp.length > 13)) throw new Error('Confira o WhatsApp: informe o DDD e o número.');
  await sysApply(f); toast('Salvo. Já está valendo.', 'ok'); router();
});
act('sysReset', async el => { const K = el.dataset.aba === 'identidade' ? ['system_name', 'slogan', 'contact_email', 'support_whatsapp', 'color_primary', 'color_accent', 'logo_path', 'icon_path'] : ['hero_title', 'hero_text', 'footer_creation', 'footer_idea', 'footer_text', 'show_slogan', 'show_creation', 'show_idea', 'show_contact']; if (!await confirmBox('Voltar esta aba ao padrão original?', 'Voltar ao padrão')) return; await sysApply(Object.fromEntries(K.map(k => [k, SYS_PADRAO[k]]))); toast('Padrão restaurado.', 'ok'); router(); });
act('sysUp', async el => { const k = el.dataset.k, f = await pickFile('image/png,image/jpeg,image/svg+xml,image/webp'); if (!checkFile(f, 2)) return; const old = (await sysRow())[k], path = `plataforma/${k === 'logo_path' ? 'logo' : 'icone'}-${Date.now()}.${fileExt(f)}`; await db.upload('marcas', path, f); await sysApply({ [k]: path }); if (old) db.delFile('marcas', old); toast('Imagem atualizada.', 'ok'); router(); });
act('sysRm', async el => { const k = el.dataset.k, old = (await sysRow())[k]; await sysApply({ [k]: null }); if (old) db.delFile('marcas', old); router(); });

/* ---------- histórico de alterações ---------- */
const CAMPO = { system_name: 'nome do sistema', slogan: 'slogan', hero_title: 'frase principal', hero_text: 'texto de apoio', color_primary: 'cor principal', color_accent: 'cor de destaque', logo_path: 'logomarca', icon_path: 'ícone', contact_email: 'e-mail de contato', support_whatsapp: 'WhatsApp de suporte', footer_creation: 'criação (rodapé)', footer_idea: 'ideia (rodapé)', footer_text: 'texto do rodapé', show_slogan: 'exibição do slogan', show_creation: 'exibição da criação', show_idea: 'exibição da ideia', show_contact: 'exibição do contato', doctor_name: 'nome', name: 'nome da clínica', council: 'CRP', specialty: 'abordagem', whatsapp: 'WhatsApp', email: 'e-mail de contato', plan_status: 'situação', master_notes: 'anotações internas' };
const ALT = { identidade_alterada: 'Identidade do sistema', cadastro_editado: 'Cadastro editado', email_alterado: 'E-mail de entrada trocado', cadastro_excluido: 'Cadastro excluído', psicologo_criado: 'Psicólogo(a) cadastrado(a)', senha_redefinida: 'Senha redefinida', cadastro_aprovado: 'Cadastro aprovado', cadastro_recusado: 'Cadastro recusado' };
route('/master/alteracoes', async () => {
  const l = await db.rpc('master_alteracoes');
  return html`${admHead('#/master/alteracoes')}<div class="card"><h2>Últimas alterações</h2>${l.length ? html`<div class="list">${l.map(a => html`<div class="li"><span class="grow"><span class="t">${ALT[a.tipo] || a.tipo}${a.alvo ? ' · ' + a.alvo : ''}</span><span class="tiny muted">${a.campos ? a.campos.split(',').map(c => CAMPO[c] || c).join(', ') + ' · ' : ''}por ${a.quem || 'sistema'}</span></span><span class="tiny muted">${fDT(a.criado_em)}</span></div>`)}</div>` : html`<p class="muted small">Nenhuma alteração ainda.</p>`}</div>`;
}, { need: 'master', nav: 'master' });

/* ---------- minha conta ---------- */
route('/master/conta', async () => html`${admHead('#/master/conta')}<div class="card"><h2>Conta da administração</h2><p>E-mail: <b>${S.user.email}</b></p><p class="tiny muted">O e-mail da administração é fixo por segurança. O e-mail de contato que aparece no site você muda em Identidade e cores.</p></div>${segCard()}`, { need: 'master', nav: 'master' });
act('pwMine', () => { modal('Trocar minha senha', String(html`<form data-form="pwMineSave" class="stack"><label class="fl">Senha atual<input class="in" type="password" name="atual" required autocomplete="current-password"></label><label class="fl">Senha nova (mín. 8 caracteres)<input class="in" type="password" name="nova" required minlength="8" autocomplete="new-password"></label><label class="fl">Repita a senha nova<input class="in" type="password" name="nova2" required minlength="8" autocomplete="new-password"></label><div class="formerr hidden"></div><button class="btn primary block">Trocar senha</button></form>`)); });
onForm('pwMineSave', async d => {
  if (d.nova !== d.nova2) throw new Error('As senhas novas não são iguais.'); if (d.nova === d.atual) throw new Error('Escolha uma senha diferente da atual.');
  let s; try { s = await db.req('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: S.user.email, password: d.atual } }); } catch (e) { throw new Error(e.net ? e.message : 'A senha atual não confere.'); }
  Auth.save(s); await db.req('/auth/v1/user', { method: 'PUT', body: { password: d.nova } }); closeModal(); toast('Senha trocada.', 'ok');
});
