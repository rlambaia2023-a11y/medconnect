/* ===== ConsultaOn · configurações do consultório e painel master ===== */
async function refreshClinic() { S.clinic = await db.one('clinics', { eq: { id: S.clinic.id } }); applyBrand(S.clinic); Object.keys(PUB).forEach(k => delete PUB[k]); }
const PRESETS = [['#00628C', '#0098B4', 'ConsultaOn'], ['#0E0E60', '#0098B4', 'Azul-marinho'], ['#0B57B3', '#14A3C7', 'Azul'], ['#0F766E', '#22C55E', 'Verde'], ['#1F2937', '#D4A017', 'Grafite e dourado'], ['#7C3AED', '#EC4899', 'Violeta'], ['#B45309', '#F59E0B', 'Terracota'], ['#9D174D', '#F472B6', 'Rosa']];

/* ---------- marca e página ---------- */
route('/meu-consultorio', async () => {
  const c = S.clinic;
  return html`<div class="pagehead"><h1>Marca e página</h1><a class="btn" href="#/m/${c.slug}" target="_blank">${icon('ext')} Ver minha página</a></div>
    <div class="grid g2 collapse">
      <div class="card"><h2>Logomarca</h2><div class="brandprev">${c.logo_path ? html`<img src="${db.publicUrl(c.logo_path)}" alt="Logomarca">` : html`<span class="cmark big">${initials(c.doctor_name)}</span>`}</div>
        <div class="row"><button class="btn sm primary" data-act="upBrand" data-k="logo_path">${icon('up')} Enviar logomarca</button>${c.logo_path ? html`<button class="btn sm ghost2" data-act="rmBrand" data-k="logo_path">Remover</button>` : ''}</div><p class="tiny muted">PNG ou SVG com fundo transparente fica melhor. Aparece no topo do painel, da página e da área do paciente.</p></div>
      <div class="card"><h2>Foto do(a) médico(a)</h2><div class="brandprev">${c.photo_path ? html`<img class="round" src="${db.publicUrl(c.photo_path)}" alt="Foto">` : html`<span class="docphoto ph">${initials(c.doctor_name)}</span>`}</div>
        <div class="row"><button class="btn sm primary" data-act="upBrand" data-k="photo_path">${icon('up')} Enviar foto</button>${c.photo_path ? html`<button class="btn sm ghost2" data-act="rmBrand" data-k="photo_path">Remover</button>` : ''}</div></div>
    </div>
    <div class="card"><h2>Cores</h2><div class="presets">${PRESETS.map(p => html`<button class="preset" data-act="preset" data-p="${p[0]}" data-a="${p[1]}" title="${p[2]}"><span style="background:${p[0]}"></span><span style="background:${p[1]}"></span></button>`)}</div>
      <form data-form="saveColors" class="row"><label class="fl">Cor principal<input type="color" name="color_primary" value="${c.color_primary}"></label><label class="fl">Cor de destaque<input type="color" name="color_accent" value="${c.color_accent}"></label><button class="btn primary">Salvar cores</button></form></div>
    <div class="card"><h2>Dados da página</h2><form data-form="saveClinic" class="grid g2 collapse">
      <label class="fl">Nome do consultório (aparece no topo)<input class="in" name="name" required value="${c.name}"></label>
      <label class="fl">Nome do(a) médico(a)<input class="in" name="doctor_name" required value="${c.doctor_name}"></label>
      <label class="fl">Registro profissional<input class="in" name="council" value="${c.council || ''}"></label>
      <label class="fl">Especialidade<input class="in" name="specialty" value="${c.specialty || ''}"></label>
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
  await db.update('clinics', { id: S.clinic.id }, { name: d.name.trim(), doctor_name: d.doctor_name.trim(), council: d.council || null, specialty: d.specialty || null, bio: d.bio || null, whatsapp: onlyDigits(d.whatsapp) || null, instagram: d.instagram || null, email: d.email || null, slug });
  if (slugMudou) registrarAuditoria('link_gerado', { canal: 'endereco_alterado' });
  await refreshClinic(); toast('Página atualizada.', 'ok'); router();
});

/* ---------- consultas e valores ---------- */
route('/servicos', async () => {
  const list = await db.list('consult_types', { eq: { clinic_id: S.clinic.id }, order: 'sort,name' });
  return html`<div class="pagehead"><h1>Consultas e valores</h1><button class="btn primary" data-act="typeEdit">${icon('plus')} Novo tipo</button></div>
    <div class="card">${list.length ? html`<div class="list">${list.map(t => html`<div class="li"><span class="grow"><span class="t">${t.name}${t.active ? '' : ' (oculta)'}</span><span class="tiny muted">${t.duration_min} min · ${BRL(t.price)}${t.description ? ' · ' + t.description : ''}</span></span><button class="btn sm" data-act="typeEdit" data-id="${t.id}">${icon('edit')} Editar</button></div>`)}</div>` : html`<p class="muted">Cadastre ao menos um tipo de consulta para abrir a agenda.</p>`}</div>
    <p class="tiny muted">A duração define o intervalo entre os horários oferecidos. Valor zero = consulta sem pagamento antecipado.</p>`;
}, { need: 'staff' });
act('typeEdit', async el => {
  const t = el.dataset.id ? await db.one('consult_types', { eq: { id: el.dataset.id } }) : { name: '', duration_min: 30, price: 0, active: true, sort: 9 };
  modal(t.id ? 'Editar consulta' : 'Novo tipo de consulta', String(html`<form data-form="typeSave" class="stack"><input type="hidden" name="id" value="${t.id || ''}">
    <label class="fl">Nome<input class="in" name="name" required value="${t.name}" placeholder="Ex.: Primeira consulta online"></label>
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
act('typeDel', async el => { if (!await confirmBox('Excluir este tipo de consulta? As consultas já marcadas continuam.', 'Excluir', true)) return; await db.remove('consult_types', { id: el.dataset.id }); closeModal(); router(); });

/* ---------- horários ---------- */
route('/horarios', async () => {
  const [av, c] = [await db.list('availability', { eq: { clinic_id: S.clinic.id }, order: 'weekday,start_time' }), S.clinic];
  return html`<div class="pagehead"><h1>Horários de atendimento online</h1></div>
    <div class="card"><p class="small muted">Defina as faixas em que você atende. Os horários são oferecidos de acordo com a duração de cada consulta. Para férias ou um dia específico, use “Bloquear horário” na agenda.</p>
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
      <div class="termo"><b>Como o paciente vê:</b><ul>${payRules(c, 300).map(r => html`<li>${r.replace(/R\$\s?300,00/g, 'valor da consulta')}</li>`)}</ul>${c.pay_mode === 'nenhum' ? html`<p>Sem cobrança antecipada: a consulta já nasce confirmada.</p>` : ''}</div>
      <div class="formerr hidden"></div><button class="btn primary">Salvar regras</button></form></div>
    <div class="card"><h2>Sala de vídeo reserva (opcional)</h2><p class="small muted">A consulta acontece na sala de vídeo do ConsultaOn. Se quiser, cadastre um link fixo seu (Google Meet, Zoom) como plano B: ele aparece na sala para você e o paciente.</p>
      <form data-form="saveExt" class="row"><input class="in grow" name="external_room_url" type="url" value="${c.external_room_url || ''}" placeholder="https://meet.google.com/abc-defg-hij"><button class="btn">Salvar</button></form></div>`;
}, { need: 'staff' });
onForm('savePay', async d => {
  if (d.pay_mode !== 'nenhum' && !d.pix_key.trim() && !d.pay_instructions.trim()) throw new Error('Informe a chave PIX ou as instruções de pagamento.');
  await db.update('clinics', { id: S.clinic.id }, { pay_mode: d.pay_mode, pix_key: d.pix_key.trim() || null, pix_holder: d.pix_holder.trim() || null, pay_instructions: d.pay_instructions.trim() || null, first_due_hours: +d.first_due_hours, second_due_min: +d.second_due_min, auto_cancel_min: +d.auto_cancel_min, auto_cancel: !!d.auto_cancel });
  await refreshClinic(); toast('Regras salvas. Valem para os próximos agendamentos.', 'ok'); router();
});
onForm('saveExt', async d => { const u = d.external_room_url.trim(); if (u && !/^https:\/\//.test(u)) throw new Error('O link precisa começar com https://'); await db.update('clinics', { id: S.clinic.id }, { external_room_url: u || null }); await refreshClinic(); toast('Salvo.', 'ok'); });

/* ---------- meu plano ---------- */
// cobrança automática pelo Asaas (função "cobranca"): o médico escolhe o plano e paga por PIX, boleto ou cartão
const PAY_ST = { PENDING: ['aguardando pagamento', 'warn'], OVERDUE: ['vencida', 'bad'], RECEIVED: ['paga', 'ok'], CONFIRMED: ['paga', 'ok'], RECEIVED_IN_CASH: ['paga', 'ok'], REFUNDED: ['estornada', ''], REFUND_REQUESTED: ['estorno pedido', ''], DELETED: ['cancelada', ''], AWAITING_RISK_ANALYSIS: ['em análise', 'warn'] };
const PAY_TYPE = { PIX: 'PIX', BOLETO: 'boleto', CREDIT_CARD: 'cartão', UNDEFINED: 'PIX, boleto ou cartão' };
const isPaid = s => ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(s);
const planPrice = p => html`<b>${BRL(p.price)}</b>${p.cycle === 'YEARLY' ? ' por ano' : ' por mês'}${p.cycle === 'YEARLY' ? html` <span class="tiny muted">(${BRL(p.price / 12)}/mês)</span>` : ''}`;
route('/plano', async () => {
  await refreshClinic();
  const c = S.clinic, open = clinicOpen(c), owner = S.member?.role === 'medico';
  const days = c.trial_until ? Math.ceil((new Date(c.trial_until) - Date.now()) / 86400000) : 0;
  const [plans, bill, pays] = await Promise.all([
    db.list('billing_plans', { eq: { active: true }, order: 'sort' }).catch(() => []),
    db.one('clinic_billing', { eq: { clinic_id: c.id } }).catch(() => null),
    db.list('billing_payments', { eq: { clinic_id: c.id }, order: 'due_date.desc', limit: 24 }).catch(() => []),
  ]);
  const subOn = bill?.status === 'ativa', cur = plans.find(p => p.id === bill?.plan_id);
  const due = pays.filter(p => ['PENDING', 'OVERDUE'].includes(p.status)).sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
  return html`<div class="pagehead"><h1>Meu plano</h1></div>
    <div class="card"><div class="row between"><h2>${c.plan_status === 'ativo' ? 'Plano ativo' : c.plan_status === 'teste' ? 'Período de teste' : 'Plano suspenso'}</h2><span class="pill ${open ? 'ok' : 'bad'}">${open ? 'página no ar' : 'página fora do ar'}</span></div>
      ${c.plan_status === 'teste' ? html`<p>${days > 0 ? html`Faltam <b>${days} dia(s)</b> do seu teste grátis (até ${fDate(c.trial_until)}).` : 'Seu período de teste terminou.'}</p>` : ''}
      ${c.plan_status === 'ativo' && c.paid_until ? html`<p>Pago até <b>${fDate(c.paid_until)}</b>.</p>` : ''}
      ${subOn && cur ? html`<p>Assinatura <b>${cur.name}</b>: ${planPrice(cur)}${bill.next_due ? html` · próxima cobrança em <b>${fDate(bill.next_due)}</b>` : ''}.</p>` : ''}
      ${bill?.status === 'cancelada' ? html`<p class="small">Assinatura cancelada.${c.paid_until ? ` Sua página fica no ar até ${fDate(c.paid_until)}.` : ''}</p>` : ''}
      ${due ? html`<div class="termo ${due.status === 'OVERDUE' ? 'warnbox' : ''}"><b>${due.status === 'OVERDUE' ? 'Mensalidade vencida' : 'Cobrança aberta'}:</b> ${BRL(due.value)} com vencimento em ${fDate(due.due_date)}. ${due.status === 'OVERDUE' ? 'Pague para não sair do ar (carência de 5 dias).' : ''}
        <div class="row" style="margin-top:8px">${due.invoice_url ? html`<a class="btn primary" href="${due.invoice_url}" target="_blank" rel="noopener">${icon('send')} Pagar agora (PIX, boleto ou cartão)</a>` : ''}</div></div>` : ''}</div>
    ${!subOn ? html`<div class="card"><h2>${c.plan_status === 'teste' && days > 0 ? 'Assine agora e continue depois do teste' : 'Escolha seu plano'}</h2>
      ${c.plan_status === 'teste' && days > 0 ? html`<p class="small muted">A primeira cobrança só vence no fim do teste (${fDate(c.trial_until)}). Você não perde nenhum dia grátis.</p>` : ''}
      ${!plans.length ? html`<p class="muted">Planos indisponíveis no momento. Fale com o suporte.</p>` : !owner ? html`<p class="muted">Só o médico responsável pode assinar o plano.</p>` : html`<form data-form="billSub" class="stack">
        <div class="grid g2 collapse">${plans.map((p, i) => html`<label class="card planopt" style="cursor:pointer;margin:0"><input type="radio" name="plan_id" value="${p.id}" ${i === 0 ? 'checked' : ''}> <b>${p.name}</b>${p.note ? html` <span class="pill ok">${p.note}</span>` : ''}<div style="margin-top:6px">${planPrice(p)}</div></label>`)}</div>
        <div class="grid g3 collapse"><label class="fl">CPF ou CNPJ de quem paga<input class="in" name="doc" inputmode="numeric" required value="${bill?.doc || ''}" placeholder="000.000.000-00"></label><label class="fl">Nome de quem paga<input class="in" name="name" required value="${bill?.payer_name || c.doctor_name || ''}"></label><label class="fl">E-mail para a cobrança<input class="in" type="email" name="email" required value="${bill?.payer_email || c.email || S.user?.email || ''}"></label></div>
        <p class="tiny muted">Pagamento pelo Asaas, por PIX, boleto ou cartão. A renovação é automática e você recebe o link de cada mensalidade por e-mail. Cancele quando quiser.</p>
        <div class="formerr hidden"></div><button class="btn primary">Assinar</button></form>`}</div>` : ''}
    ${subOn && owner ? html`<div class="card"><h2>Assinatura</h2><div class="row">${plans.filter(p => p.id !== bill.plan_id).map(p => html`<button class="btn" data-act="billSwap" data-plan="${p.id}">Trocar para o plano ${p.name} (${BRL(p.price)})</button>`)}
      <button class="btn" data-act="billSync">Atualizar pagamentos</button><button class="btn danger" data-act="billCancel">Cancelar assinatura</button></div></div>` : ''}
    ${pays.length ? html`<div class="card"><h2>Cobranças</h2><div class="list">${pays.map(p => { const st = PAY_ST[p.status] || [p.status.toLowerCase(), '']; return html`<div class="li"><span class="grow"><span class="t">${BRL(p.value)} · vence ${fDate(p.due_date)}</span><span class="tiny muted">${p.paid_at ? 'paga em ' + fDate(p.paid_at) + ' · ' : ''}${PAY_TYPE[p.billing_type] || ''}</span></span><span class="pill ${st[1]}">${st[0]}</span>${p.invoice_url ? html`<a class="btn sm" href="${p.invoice_url}" target="_blank" rel="noopener">${isPaid(p.status) ? 'Recibo' : 'Pagar'}</a>` : ''}</div>`; })}</div></div>` : ''}
    <p class="tiny muted">Dúvidas? <a target="_blank" rel="noopener" href="mailto:mh.cuidarsaude@gmail.com?subject=${encodeURIComponent('ConsultaOn - plano do consultório ' + c.name)}">Fale com o ConsultaOn</a>.</p>`;
}, { need: 'staff' });
function billDone(r, msg) {
  if (r?.invoice_url) modal('Assinatura criada', String(html`<p>${msg}</p><p>Primeira cobrança: vencimento em <b>${fDate(r.due)}</b>. Você também recebe o link por e-mail.</p><a class="btn primary block" href="${r.invoice_url}" target="_blank" rel="noopener">${icon('send')} Abrir página de pagamento</a>`));
  else toast(msg, 'ok');
  router();
}
onForm('billSub', async d => {
  if (!d.plan_id) throw new Error('Escolha um plano.');
  const r = await db.fn('cobranca', { action: 'assinar', clinic_id: S.clinic.id, plan_id: d.plan_id, doc: d.doc, name: d.name, email: d.email });
  billDone(r, 'Pronto! Sua assinatura foi criada.');
});
act('billSwap', async el => {
  if (!await confirmBox('Trocar de plano? A cobrança aberta do plano atual é cancelada e uma nova é criada. O período já pago é mantido.', 'Trocar')) return;
  const r = await db.fn('cobranca', { action: 'trocar', clinic_id: S.clinic.id, plan_id: el.dataset.plan });
  billDone(r, 'Plano trocado.');
});
act('billCancel', async () => {
  if (!await confirmBox('Cancelar a assinatura? Sua página fica no ar até o fim do período já pago e depois sai do ar.', 'Cancelar assinatura', true)) return;
  await db.fn('cobranca', { action: 'cancelar', clinic_id: S.clinic.id }); toast('Assinatura cancelada.', 'ok'); router();
});
act('billSync', async () => { await db.fn('cobranca', { action: 'atualizar', clinic_id: S.clinic.id }); await refreshClinic(); toast('Pagamentos atualizados.', 'ok'); router(); });

/* ---------- painel master ---------- */
route('/master', async (_, q) => {
  const [clinics, counts, plans, bills] = await Promise.all([db.list('clinics', { order: 'created_at.desc' }), db.list('appointments', { select: 'clinic_id,status' }), db.list('billing_plans', { order: 'sort' }).catch(() => []), db.list('clinic_billing', { select: 'clinic_id,plan_id,status,next_due' }).catch(() => [])]);
  const billOf = id => bills.find(b => b.clinic_id === id);
  const n = id => counts.filter(a => a.clinic_id === id).length, done = id => counts.filter(a => a.clinic_id === id && a.status === 'finalizada').length;
  const f = q.get('f') || 'todos', shown = clinics.filter(c => f === 'todos' || (f === 'fora' ? !clinicOpen(c) : (f === 'pendente' || f === 'recusado') ? clinicApproval(c) === f : c.plan_status === f));
  return html`<div class="pagehead"><h1>Painel master · ConsultaOn</h1><a class="btn" href="#/auditoria">${icon('shield')} Auditoria e Uso</a></div>
    <div class="grid g4" style="margin-bottom:14px;grid-template-columns:repeat(auto-fit,minmax(140px,1fr))"><div class="card kpi"><div class="l">Consultórios</div><div class="v">${clinics.length}</div></div><div class="card kpi"><div class="l">Aguardando aprovação</div><div class="v">${clinics.filter(c => clinicApproval(c) === 'pendente').length}</div></div><div class="card kpi"><div class="l">Ativos (pagantes)</div><div class="v">${clinics.filter(c => c.plan_status === 'ativo').length}</div></div><div class="card kpi"><div class="l">Em teste</div><div class="v">${clinics.filter(c => c.plan_status === 'teste' && clinicOpen(c)).length}</div></div><div class="card kpi"><div class="l">Fora do ar</div><div class="v">${clinics.filter(c => !clinicOpen(c)).length}</div></div></div>
    <div class="card"><div class="seg">${[['todos', 'Todos'], ['pendente', 'Pendentes'], ['recusado', 'Recusados'], ['ativo', 'Ativos'], ['teste', 'Em teste'], ['suspenso', 'Suspensos'], ['fora', 'Fora do ar']].map(([k, l]) => html`<a class="${f === k ? 'on' : ''}" href="#/master?f=${k}">${l}</a>`)}</div>
      ${shown.length ? html`<div class="list">${shown.map(c => { const ap = clinicApproval(c); return html`<div class="li mrow"><span class="cmark sm" style="background:${c.color_primary}">${initials(c.doctor_name)}</span><span class="grow"><span class="t">${c.name}</span><span class="tiny muted">${c.doctor_name} · ${c.council || ''} · ${c.email || ''} · ${fPhone(c.whatsapp)}</span><span class="tiny muted">criado ${fDate(c.created_at)} · ${n(c.id)} consultas (${done(c.id)} finalizadas)${c.plan_status === 'teste' ? ' · teste até ' + fDate(c.trial_until) : ''}${c.paid_until ? ' · pago até ' + fDate(c.paid_until) : ''}${billOf(c.id)?.status === 'ativa' ? ' · assinatura ' + (billOf(c.id).plan_id || '') + (billOf(c.id).next_due ? ', próx. ' + fDate(billOf(c.id).next_due) : '') : billOf(c.id)?.status === 'cancelada' ? ' · assinatura cancelada' : ''}${approvalNotes(c) ? ' · ' + approvalNotes(c) : ''}</span></span>
        <span class="pill ${ap === 'pendente' ? 'warn' : ap === 'recusado' ? 'bad' : c.plan_status === 'ativo' ? 'ok' : c.plan_status === 'teste' ? 'warn' : 'bad'}">${ap === 'pendente' ? 'aguardando aprovação' : ap === 'recusado' ? 'recusado' : c.plan_status}</span><a class="btn sm" href="#/m/${c.slug}" target="_blank">Página</a>${ap !== 'aprovado' ? html`<button class="btn sm primary" data-act="mApprove" data-id="${c.id}">Aprovar</button>` : ''}${ap === 'pendente' ? html`<button class="btn sm" data-act="mReject" data-id="${c.id}">Recusar</button>` : ''}<button class="btn sm ${ap === 'aprovado' ? 'primary' : ''}" data-act="mEdit" data-id="${c.id}">Gerenciar</button></div>`; })}</div>` : html`<p class="muted">Nenhum consultório neste filtro.</p>`}</div>
    <div class="card"><h2>Cobrança automática (Asaas)</h2>
      <p class="small muted">Os consultórios assinam em Meu plano e pagam por PIX, boleto ou cartão. O pagamento ativa o consultório sozinho; 5 dias de atraso suspendem. Chave em Supabase → Edge Functions → Secrets: <code>ASAAS_API_KEY</code> e <code>ASAAS_ENV</code> (sandbox ou production).</p>
      <div class="row"><button class="btn" data-act="mAsaasDiag">Testar chave do Asaas</button><button class="btn primary" data-act="mAsaasHook">Configurar webhook no Asaas</button></div>
      <div class="list" style="margin-top:10px">${plans.map(p => html`<div class="li"><span class="grow"><span class="t">${p.name}${p.active ? '' : ' (inativo)'}</span><span class="tiny muted">${BRL(p.price)} ${p.cycle === 'YEARLY' ? 'por ano' : 'por mês'}${p.note ? ' · ' + p.note : ''}</span></span><button class="btn sm" data-act="mPlan" data-id="${p.id}">Editar</button></div>`)}</div>
      <p class="tiny muted">Preço novo vale para quem assinar depois; assinaturas já criadas mantêm o valor.</p></div>
    <p class="tiny muted">Cada médico cria a conta em ${location.host}/#/criar-conta e fica aguardando aprovação aqui no painel master. Ao aprovar, o médico já pode entrar e os 14 dias de teste começam. Aqui você também ativa, suspende, prorroga e redefine a senha do médico.</p>`;
}, { need: 'master' });
act('mAsaasDiag', async () => { const r = await db.fn('cobranca', { action: 'diagnostico' }); modal('Asaas', String(html`<p>Chave funcionando (${r.env === 'production' ? 'produção' : 'sandbox de testes'}).</p>${r.conta ? html`<p>Conta: <b>${r.conta}</b></p>` : ''}`)); });
act('mAsaasHook', async () => { const r = await db.fn('cobranca', { action: 'webhook_setup' }); modal('Webhook configurado', String(html`<p>O Asaas vai avisar os pagamentos em:</p><p><code>${r.url}</code></p><p class="small muted">Ambiente: ${r.env === 'production' ? 'produção' : 'sandbox de testes'}.</p>`)); });
act('mPlan', async el => {
  const p = await db.one('billing_plans', { eq: { id: el.dataset.id } });
  modal('Plano ' + p.name, String(html`<form data-form="mPlanSave" class="stack"><input type="hidden" name="id" value="${p.id}">
    <div class="grid g2"><label class="fl">Nome<input class="in" name="name" value="${p.name}" required></label><label class="fl">Preço (R$)<input class="in" type="number" step="0.01" min="1" name="price" value="${p.price}" required></label></div>
    <label class="fl">Destaque (opcional)<input class="in" name="note" value="${p.note || ''}" placeholder="ex.: 2 meses grátis"></label>
    <label class="chk"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Disponível para assinar</label>
    <div class="formerr hidden"></div><button class="btn primary block">Salvar</button></form>`));
});
onForm('mPlanSave', async d => { const price = Number(String(d.price).replace(',', '.')); if (!(price > 0)) throw new Error('Preço inválido.'); await db.update('billing_plans', { id: d.id }, { name: d.name.trim(), price, note: d.note.trim() || null, active: !!d.active }); closeModal(); toast('Plano salvo.', 'ok'); router(); });
async function setClinicApproval(c, status, extra = {}) {
  const was = clinicApproval(c);
  const patch = { ...extra, master_notes: withApprovalMark(extra.master_notes ?? approvalNotes(c), status) };
  if (status === 'aprovado' && patch.plan_status === undefined) {
    const paid = patch.paid_until ?? c.paid_until;
    patch.plan_status = paid && paid >= ymd(new Date()) ? 'ativo' : 'teste';
  }
  if (status === 'aprovado' && patch.plan_status === 'teste' && (was !== 'aprovado' || (patch.trial_until && new Date(patch.trial_until) <= new Date()))) patch.trial_until = new Date(Date.now() + 14 * 86400000).toISOString();
  if (status === 'recusado') patch.plan_status = 'suspenso';
  await db.update('clinics', { id: c.id }, patch);
  if (status === 'aprovado') {
    await db.req(`/rest/v1/consult_types?clinic_id=eq.${c.id}`, { method: 'PATCH', body: { active: true } }).catch(() => { });
    const av = await db.list('availability', { eq: { clinic_id: c.id } }).catch(() => []);
    if (!av.length) { const rows = []; for (let d = 1; d <= 5; d++) rows.push({ clinic_id: c.id, weekday: d, start_time: '08:00', end_time: '12:00' }, { clinic_id: c.id, weekday: d, start_time: '14:00', end_time: '18:00' }); await db.insert('availability', rows).catch(() => { }); }
  } else {
    await db.req(`/rest/v1/consult_types?clinic_id=eq.${c.id}`, { method: 'PATCH', body: { active: false } }).catch(() => { });
  }
}
act('mApprove', async el => {
  const c = await db.one('clinics', { eq: { id: el.dataset.id } });
  if (!await confirmBox(`Aprovar o cadastro de ${c.doctor_name} (${c.name})? O médico poderá entrar normalmente e os 14 dias de teste começam agora.`, 'Aprovar')) return;
  await setClinicApproval(c, 'aprovado'); toast('Cadastro aprovado. O médico já pode entrar.', 'ok'); router();
});
act('mReject', async el => {
  const c = await db.one('clinics', { eq: { id: el.dataset.id } });
  if (!await confirmBox(`Recusar o cadastro de ${c.doctor_name} (${c.name})? O médico não conseguirá entrar e a página fica fora do ar. Você pode aprovar depois, se mudar de ideia.`, 'Recusar', true)) return;
  await setClinicApproval(c, 'recusado'); toast('Cadastro recusado/desativado.', 'ok'); router();
});
act('mEdit', async el => {
  const c = await db.one('clinics', { eq: { id: el.dataset.id } });
  modal('Gerenciar · ' + c.name, String(html`<form data-form="mSave" class="stack"><input type="hidden" name="id" value="${c.id}">
    <label class="fl">Aprovação do cadastro<select class="in" name="approval">${[['pendente', 'Aguardando aprovação'], ['aprovado', 'Aprovado'], ['recusado', 'Recusado/desativado']].map(([v, l]) => html`<option value="${v}" ${clinicApproval(c) === v ? 'selected' : ''}>${l}</option>`)}</select></label>
    <label class="fl">Situação<select class="in" name="plan_status">${['teste', 'ativo', 'suspenso'].map(s => html`<option ${c.plan_status === s ? 'selected' : ''}>${s}</option>`)}</select></label>
    <div class="grid g2"><label class="fl">Teste até<input class="in" type="date" name="trial_until" value="${c.trial_until ? ymd(c.trial_until) : ''}"></label><label class="fl">Pago até<input class="in" type="date" name="paid_until" value="${c.paid_until || ''}"></label></div>
    <label class="fl">Anotações internas<textarea class="in" name="master_notes" rows="2">${approvalNotes(c)}</textarea></label>
    <div class="formerr hidden"></div><button class="btn primary block">Salvar</button></form>
    <hr><button class="btn block" data-act="mPw" data-id="${c.id}">${icon('lock')} Redefinir senha do médico</button>`));
});
onForm('mSave', async d => { const c = await db.one('clinics', { eq: { id: d.id } }); await setClinicApproval(c, d.approval, { plan_status: d.plan_status, trial_until: d.trial_until ? new Date(d.trial_until + 'T23:59:00').toISOString() : null, paid_until: d.paid_until || null, master_notes: d.master_notes || null }); closeModal(); toast('Consultório atualizado.', 'ok'); router(); });
act('mPw', async el => { const pw = await askText('Nova senha do médico', 'Nova senha (mín. 8)', { value: 'Mc' + Math.random().toString(36).slice(2, 8) + '!', ok: 'Definir' }); if (!pw) return; await db.fn('conta', { action: 'definir_senha', clinic_id: el.dataset.id, password: pw }); modal('Senha definida', `<p>Nova senha: <code>${esc(pw)}</code></p><p class="small muted">Envie ao médico por um canal seguro.</p>`); });

/* ---------- Google: Agenda e Gmail do consultório ---------- */
const GOOGLE_TESTE = 'medconectamed@gmail.com'; // conta de teste do sistema; cada cliente troca pela própria
route('/google', async (_, q) => {
  const c = S.clinic;
  const st = (await db.rpc('google_status', { p_clinic: c.id }).catch(() => null))?.[0] || null;
  const hint = c.google_email_hint || GOOGLE_TESTE;
  if (q.get('ok')) after(() => toast('Conta Google conectada!', 'ok'));
  return html`<div class="pagehead"><h1>Google: agenda e e-mail</h1></div>
    ${q.get('erro') ? html`<div class="banner bad">${q.get('erro')}</div>` : ''}
    <div class="card ${st ? 'hi' : ''}"><h2>${icon('globe')} Conta Google do consultório</h2>
      ${st ? html`<p>Conectado como <b>${st.google_email}</b> desde ${fDT(st.connected_at)}.${st.last_sync_at ? html` <span class="tiny muted">Última sincronização: ${fDT(st.last_sync_at)}.</span>` : ''}</p>
        ${st.last_error ? html`<div class="banner bad">${st.last_error}</div>` : html`<p class="small ok-t">${icon('check')} Funcionando.</p>`}`
      : html`<p class="small muted">Nenhuma conta conectada. Conecte o Gmail do consultório para o sistema configurar tudo sozinho.</p>`}
      <form data-form="gConnect" class="stack" style="margin-top:10px">
        <label class="fl">E-mail Gmail do consultório (para clientes novos, troque pelo Gmail deles)
          <input class="in" name="hint" type="email" required value="${st?.google_email || hint}" placeholder="consultorio@gmail.com"></label>
        <div class="row"><button class="btn primary">${icon('globe')} ${st ? 'Trocar / reconectar conta Google' : 'Conectar com o Google'}</button>
          ${st ? html`<button type="button" class="btn" data-act="gTest">${icon('check')} Testar agenda e e-mail</button><button type="button" class="btn danger" data-act="gOff">Desconectar</button>` : ''}</div>
        <p class="tiny muted">Na tela do Google, entre com essa conta e marque <b>todas</b> as permissões (Agenda e enviar e-mails). Pode trocar de conta quando quiser.</p>
      </form></div>
    ${st ? html`<div class="card"><h2>O que o sistema faz sozinho</h2>
      <form data-form="gPrefs" class="stack">
        <label class="chk"><input type="checkbox" name="cal" ${st.sync_calendar ? 'checked' : ''}> Colocar cada consulta na Agenda Google (com o link da sala, status e dados do paciente). Cancelou, sai da agenda; remarcou, muda o horário.</label>
        <label class="chk"><input type="checkbox" name="mail" ${st.send_emails ? 'checked' : ''}> Enviar e-mails aos pacientes pelo Gmail do consultório: consulta agendada, confirmada (com o link da sala), remarcada e cancelada.</label>
        <div><button class="btn primary">Salvar</button></div></form></div>` : html`<div class="card"><h2>Depois de conectar</h2><ul class="small">
        <li>Cada consulta nova entra na sua Agenda Google, com o link da sala de vídeo.</li>
        <li>O paciente recebe os e-mails (agendada, confirmada, remarcada, cancelada) saindo do seu Gmail.</li>
        <li>Nada mais para configurar: vale também para as consultas marcadas pela página de agendamento.</li></ul></div>`}`;
}, { need: 'staff' });
onForm('gConnect', async d => {
  const hint = d.hint.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hint)) throw new Error('Informe um e-mail válido.');
  if (hint !== S.clinic.google_email_hint) { await db.update('clinics', { id: S.clinic.id }, { google_email_hint: hint }); S.clinic.google_email_hint = hint; }
  const r = await db.fn('google', { action: 'auth_url', clinic_id: S.clinic.id, login_hint: hint });
  location.href = r.url;
});
onForm('gPrefs', async d => { await db.rpc('google_settings', { p_clinic: S.clinic.id, p_calendar: !!d.cal, p_emails: !!d.mail }); toast('Salvo.', 'ok'); router(); });
act('gTest', async () => {
  const r = await db.fn('google', { action: 'test', clinic_id: S.clinic.id });
  const ok = r.agenda === 'ok' && r.email === 'ok';
  toast(ok ? 'Agenda e e-mail funcionando! Confira a caixa de entrada da conta Google.' : `Agenda: ${r.agenda} · E-mail: ${r.email}`, ok ? 'ok' : 'bad');
  router();
});
act('gOff', async () => { if (!await confirmBox('Desconectar a conta Google? As consultas deixam de ir para a agenda e os e-mails param.', 'Desconectar', true)) return; await db.fn('google', { action: 'disconnect', clinic_id: S.clinic.id }); toast('Conta Google desconectada.', 'ok'); router(); });
