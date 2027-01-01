/* ===== PsiCuidar · painel do(a) psicólogo(a) ===== */
const pmap = async ids => { ids = [...new Set(ids.filter(Boolean))]; if (!ids.length) return {}; const l = await db.list('patients', { in: { id: ids } }); return Object.fromEntries(l.map(p => [p.id, p])); };
const pageLink = () => siteUrl('/m/' + S.clinic.slug);

/* ---------- início ---------- */
route('/painel', async (_, q) => {
  const c = S.clinic, t0 = startOfDay(new Date()), t1 = addDays(t0, 1);
  const [today, pendRec, upcoming, nTypes, nAv] = await Promise.all([
    db.list('appointments', { eq: { clinic_id: c.id }, gte: { starts_at: t0.toISOString() }, lt: { starts_at: t1.toISOString() }, order: 'starts_at' }),
    db.list('receipts', { eq: { clinic_id: c.id, status: 'enviado' }, select: 'id,appointment_id,amount' }),
    db.list('appointments', { eq: { clinic_id: c.id }, gte: { starts_at: t1.toISOString() }, in: { status: ['aguardando_pagamento', 'confirmado'] }, order: 'starts_at', limit: 8 }),
    db.list('consult_types', { eq: { clinic_id: c.id, active: true }, select: 'id' }),
    db.list('availability', { eq: { clinic_id: c.id }, select: 'id' }),
  ]);
  const pm = await pmap([...today, ...upcoming].map(a => a.patient_id));
  const live = today.filter(a => a.status === 'em_atendimento'), waiting = today.filter(a => a.waiting_since && ['confirmado', 'aguardando_pagamento'].includes(a.status));
  const next = today.filter(a => ['confirmado', 'aguardando_pagamento'].includes(a.status) && !waiting.includes(a) && +new Date(a.ends_at) >= Date.now());
  const waitPay = [...today, ...upcoming].filter(a => a.status === 'aguardando_pagamento').length;
  after(() => { clearInterval(window.__dashT); window.__dashT = setInterval(() => { if (location.hash.startsWith('#/painel') && !document.getElementById('modal')) router(); else if (!location.hash.startsWith('#/painel')) clearInterval(window.__dashT); }, 25000); });
  const row = (a, extra) => html`<div class="li"><b class="small tm">${fTime(a.starts_at)}</b><a class="grow" href="#/consulta/${a.id}"><span class="t">${pname(pm[a.patient_id])}</span><span class="tiny muted">${a.type_name || ''}${extra ? ' · ' + extra : ''}</span></a>${stPill(a)}
    ${['confirmado', 'em_atendimento', 'aguardando_pagamento'].includes(a.status) ? html`<button class="btn accent sm" data-act="startCall" data-id="${a.id}">${icon('video')} ${a.status === 'em_atendimento' ? 'Voltar à chamada' : 'Atender'}</button>` : ''}</div>`;
  const checklist = [
    [!!c.logo_path, 'Enviar a logomarca e escolher as cores', '#/meu-consultorio'],
    [!!c.bio, 'Escrever a apresentação da página', '#/meu-consultorio'],
    [nTypes.length > 0, 'Conferir sessões e valores', '#/servicos'],
    [nAv.length > 0, 'Definir os horários de atendimento', '#/horarios'],
    [!!c.pix_key || c.pay_mode !== 'nenhum', 'Definir como você recebe (chave PIX e regras)', '#/pagamentos'],
    [!!c.contract_reviewed_at, 'Revisar o contrato terapêutico', '#/contrato'],
  ];
  const todo = checklist.filter(x => !x[0]);
  return html`<div class="pagehead"><h1>Olá, ${c.doctor_name.split(' ').slice(0, 2).join(' ')}</h1><a class="btn primary" href="#/agenda?novo=1">${icon('plus')} Nova sessão</a></div>
    ${q.get('novo') ? html`<div class="card hi"><h2>Seu consultório online está criado</h2><p>Siga os passos abaixo para deixar a página com a sua cara e comece a divulgar o link.</p></div>` : ''}
    <div class="card linkcard"><div class="grow"><div class="small muted">Seu link de agendamento</div><b class="lnk">${pageLink()}</b></div>
      <div class="row"><button class="btn sm" data-act="copy" data-text="${pageLink()}">${icon('copy')} Copiar</button><a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Agende sua sessão online comigo: ' + pageLink())}">${icon('wa')} Enviar</a><a class="btn sm" href="#/m/${c.slug}" target="_blank">${icon('ext')} Abrir</a></div></div>
    ${todo.length ? html`<div class="card"><h2>Deixe seu consultório pronto (${checklist.length - todo.length}/${checklist.length})</h2><div class="list">${checklist.map(x => html`<a class="li" href="${x[2]}"><span class="ck ${x[0] ? 'on' : ''}">${icon('check')}</span><span class="grow ${x[0] ? 'muted strike' : ''}">${x[1]}</span>${icon('chev')}</a>`)}</div></div>` : ''}
    <div class="grid g4" style="margin:14px 0">
      <div class="card kpi"><div class="l">Em atendimento</div><div class="v">${live.length}</div></div>
      <div class="card kpi"><div class="l">Na sala de espera</div><div class="v acc">${waiting.length}</div></div>
      <a class="card kpi" href="#/agenda"><div class="l">Sessões hoje</div><div class="v">${today.filter(a => a.status !== 'cancelado').length}</div></a>
      <a class="card kpi" href="#/financeiro"><div class="l">Comprovantes a conferir</div><div class="v ${pendRec.length ? 'warn-t' : ''}">${pendRec.length}</div></a>
    </div>
    <div class="card"><div class="row between"><h2>Hoje no consultório virtual</h2><span class="tiny muted">atualiza sozinho</span></div>
      ${live.length ? html`<h3 class="sub">Em atendimento</h3><div class="list">${live.map(a => row(a, a.started_at ? 'desde ' + fTime(a.started_at) : ''))}</div>` : ''}
      ${waiting.length ? html`<h3 class="sub">Sala de espera</h3><div class="list">${waiting.map(a => row(a, 'aguardando desde ' + fTime(a.waiting_since)))}</div>` : ''}
      ${next.length ? html`<h3 class="sub">Próximas de hoje</h3><div class="list">${next.map(a => row(a, ''))}</div>` : ''}
      ${!live.length && !waiting.length && !next.length ? html`<div class="empty">${icon('video')}<div>Nenhuma sessão online pendente para hoje.</div></div>` : ''}
    </div>
    <div class="card"><div class="row between"><h2>Próximos dias</h2>${waitPay ? html`<span class="pill warn">${waitPay} aguardando pagamento</span>` : ''}</div>
      ${upcoming.length ? html`<div class="list">${upcoming.map(a => html`<a class="li" href="#/consulta/${a.id}"><span class="grow"><span class="t">${pname(pm[a.patient_id])}</span><span class="tiny muted">${fLong(a.starts_at)} · ${fTime(a.starts_at)} · ${a.type_name || ''}</span></span>${stPill(a)}</a>`)}</div>` : html`<p class="muted small">Nada marcado para os próximos dias.</p>`}</div>`;
}, { need: 'staff' });

act('startCall', async el => {
  const a = await db.one('appointments', { eq: { id: el.dataset.id } });
  if (a.status === 'aguardando_pagamento' && !await confirmBox('O pagamento desta sessão ainda não foi confirmado. Atender mesmo assim?', 'Atender assim mesmo')) return;
  if (a.status !== 'em_atendimento') await db.update('appointments', { id: a.id }, { status: 'em_atendimento', started_at: a.started_at || new Date().toISOString() });
  go('#/sala/' + a.id);
});

/* ---------- agenda ---------- */
route('/agenda', async (_, q) => {
  const c = S.clinic;
  const day = q.get('d') ? parseYmd(q.get('d')) : startOfDay(new Date());
  const from = addDays(day, -((day.getDay() + 6) % 7)), to = addDays(from, 7);
  const [appts, blocks] = await Promise.all([
    db.list('appointments', { eq: { clinic_id: c.id }, gte: { starts_at: from.toISOString() }, lt: { starts_at: to.toISOString() }, order: 'starts_at' }),
    db.list('blocks', { eq: { clinic_id: c.id }, gte: { ends_at: from.toISOString() }, lt: { starts_at: to.toISOString() }, order: 'starts_at' }),
  ]);
  const pm = await pmap(appts.map(a => a.patient_id));
  const showCanc = q.get('c') === '1';
  if (q.get('novo')) after(() => ACTS.newAppt());
  const days = [...Array(7)].map((_, i) => addDays(from, i));
  return html`<div class="pagehead"><h1>Agenda</h1><div class="row"><button class="btn" data-act="newBlock">${icon('lock')} Bloquear horário</button><button class="btn primary" data-act="newAppt">${icon('plus')} Nova sessão</button></div></div>
    <div class="card"><div class="weeknav"><a class="btn sm" href="#/agenda?d=${ymd(addDays(from, -7))}">${icon('chevl')}</a><b>${fDate(from)} a ${fDate(addDays(from, 6))}</b><a class="btn sm" href="#/agenda?d=${ymd(addDays(from, 7))}">${icon('chev')}</a><a class="btn sm ghost2" href="#/agenda">Hoje</a>
      <label class="chk small"><input type="checkbox" ${showCanc ? 'checked' : ''} onchange="location.hash='#/agenda?d=${ymd(from)}'+(this.checked?'&c=1':'')"> mostrar canceladas</label></div>
      ${days.map(d => {
        const list = appts.filter(a => ymd(a.starts_at) === ymd(d) && (showCanc || a.status !== 'cancelado'));
        const bl = blocks.filter(b => ymd(b.starts_at) <= ymd(d) && ymd(b.ends_at) >= ymd(d));
        return html`<div class="aday ${ymd(d) === ymd(new Date()) ? 'today' : ''}"><div class="adh">${fLong(d)}</div>
          ${bl.map(b => html`<div class="li blk"><span class="grow small">${icon('lock')} Bloqueado ${fTime(b.starts_at)}–${fTime(b.ends_at)}${b.reason ? ' · ' + b.reason : ''}</span><button class="iconbtn" data-act="delBlock" data-id="${b.id}" aria-label="Remover bloqueio">${icon('trash')}</button></div>`)}
          ${list.length ? list.map(a => html`<a class="li" href="#/consulta/${a.id}"><b class="small tm">${fTime(a.starts_at)}</b><span class="grow"><span class="t">${pname(pm[a.patient_id])}</span><span class="tiny muted">${a.type_name || ''} · ${BRL(a.fee)}</span></span>${stPill(a)}</a>`) : !bl.length ? html`<div class="tiny muted pad">Sem sessões</div>` : ''}</div>`;
      })}</div>`;
}, { need: 'staff' });

act('newAppt', async el => {
  const pre = el?.dataset?.pid;
  const [types, pats] = await Promise.all([db.list('consult_types', { eq: { clinic_id: S.clinic.id, active: true }, order: 'sort' }), db.list('patients', { eq: { clinic_id: S.clinic.id }, order: 'name', select: 'id,name,social_name' })]);
  modal('Nova sessão online', String(html`<form data-form="saveAppt" class="stack">
    <label class="fl">Paciente<select class="in" name="patient_id"><option value="">+ Paciente novo (preencha abaixo)</option>${pats.map(p => html`<option value="${p.id}" ${pre === p.id ? 'selected' : ''}>${pname(p)}</option>`)}</select></label>
    <div class="grid g2 collapse ${pre ? 'hidden' : ''}" id="newpat"><label class="fl">Nome do paciente novo<input class="in" name="name"></label><label class="fl">WhatsApp<input class="in" name="phone"></label><label class="fl span2">E-mail (opcional)<input class="in" name="email" type="email"></label></div>
    <label class="fl">Tipo de sessão<select class="in" name="type" required>${types.map(t => html`<option value="${t.id}" data-p="${t.price}" data-d="${t.duration_min}">${t.name} · ${t.duration_min} min · ${BRL(t.price)}</option>`)}</select></label>
    <div class="grid g2"><label class="fl">Data<input class="in" type="date" name="date" required value="${ymd(new Date())}"></label><label class="fl">Hora<input class="in" type="time" name="time" required></label></div>
    <div class="grid g2"><label class="fl">Repetir<select class="in" name="rep"><option value="0">Não repetir</option><option value="7">Toda semana</option><option value="14">A cada 15 dias</option></select></label><label class="fl">Quantas sessões<input class="in" type="number" name="times" min="2" max="52" value="12"></label></div>
    <label class="chk"><input type="checkbox" name="paid"> Pagamento já combinado/recebido (marca como confirmada)</label>
    <div class="formerr hidden"></div><button class="btn primary block">Agendar</button></form>`));
});
onForm('saveAppt', async d => {
  let pid = d.patient_id;
  if (!pid) { if (!d.name || d.name.trim().length < 3) throw new Error('Escolha um paciente ou informe o nome do paciente novo.'); pid = (await db.insert('patients', { clinic_id: S.clinic.id, name: d.name.trim(), phone: onlyDigits(d.phone) || null, email: d.email || null })).id; }
  const t = await db.one('consult_types', { eq: { id: d.type } });
  const st = new Date(`${d.date}T${d.time}`), en = new Date(+st + t.duration_min * 60000);
  const step = +d.rep || 0, n = step ? Math.min(52, Math.max(2, +d.times || 2)) : 1, series = n > 1 ? uid() : null;
  const pay = d.paid || Number(t.price) === 0 || S.clinic.pay_mode === 'nenhum';
  const dates = [...Array(n)].map((_, i) => { const s = addDays(st, i * step); return [s, new Date(+s + t.duration_min * 60000)]; });
  const busy = await db.list('appointments', { eq: { clinic_id: S.clinic.id }, lt: { starts_at: dates.at(-1)[1].toISOString() }, gt: { ends_at: st.toISOString() }, neq: { status: 'cancelado' }, select: 'starts_at,ends_at' });
  const hit = ([s, e]) => busy.some(b => new Date(b.starts_at) < e && new Date(b.ends_at) > s), clash = dates.filter(hit);
  let use = dates;
  if (clash.length) {
    const txt = clash.slice(0, 4).map(c => fDate(c[0])).join(', ');
    if (n === 1) { if (!await confirmBox('Já existe sessão nesse horário. Agendar mesmo assim?', 'Agendar')) return; }
    else { use = dates.filter(x => !hit(x)); if (!use.length) throw new Error('Todas essas datas já têm sessão nesse horário.'); if (!await confirmBox(`Já existe sessão nesse horário em ${txt}${clash.length > 4 ? ' e outras datas' : ''}. Marcar só as ${use.length} datas livres?`, 'Marcar as livres')) return; }
  }
  const made = await db.insert('appointments', use.map(([s, e]) => ({ clinic_id: S.clinic.id, patient_id: pid, consult_type_id: t.id, type_name: t.name, starts_at: s.toISOString(), ends_at: e.toISOString(), fee: t.price, pay_mode: pay ? 'nenhum' : S.clinic.pay_mode, status: pay ? 'confirmado' : 'aguardando_pagamento', booked_by_patient: false, series_id: series })));
  closeModal(); toast(use.length > 1 ? `${use.length} sessões agendadas.` : 'Sessão agendada.', 'ok'); go(use.length > 1 ? '#/paciente/' + pid : '#/consulta/' + made[0].id);
});
document.addEventListener('change', e => { if (e.target.name === 'patient_id' && e.target.closest('[data-form=saveAppt]')) document.getElementById('newpat').classList.toggle('hidden', !!e.target.value); });
act('newBlock', () => modal('Bloquear horário', String(html`<form data-form="saveBlock" class="stack">
  <div class="grid g2"><label class="fl">De (data)<input class="in" type="date" name="d1" required value="${ymd(new Date())}"></label><label class="fl">Hora<input class="in" type="time" name="h1" value="00:00"></label>
  <label class="fl">Até (data)<input class="in" type="date" name="d2" required value="${ymd(new Date())}"></label><label class="fl">Hora<input class="in" type="time" name="h2" value="23:59"></label></div>
  <label class="fl">Motivo (opcional)<input class="in" name="reason" placeholder="Férias, congresso…"></label><div class="formerr hidden"></div><button class="btn primary block">Bloquear</button></form>`)));
onForm('saveBlock', async d => { const s = new Date(`${d.d1}T${d.h1 || '00:00'}`), e = new Date(`${d.d2}T${d.h2 || '23:59'}`); if (e <= s) throw new Error('O fim precisa ser depois do início.'); await db.insert('blocks', { clinic_id: S.clinic.id, starts_at: s.toISOString(), ends_at: e.toISOString(), reason: d.reason || null }); closeModal(); toast('Horário bloqueado: não aparece mais para agendamento.', 'ok'); router(); });
act('delBlock', async el => { if (!await confirmBox('Remover este bloqueio?', 'Remover')) return; await db.remove('blocks', { id: el.dataset.id }); router(); });

/* ---------- detalhe da sessão ---------- */
route('/consulta/:id', async ({ id }) => {
  const a = await db.one('appointments', { eq: { id } }); if (!a) return html`<div class="card">Sessão não encontrada.</div>`;
  const [p, recs, note, docs, fb] = await Promise.all([db.one('patients', { eq: { id: a.patient_id } }), db.list('receipts', { eq: { appointment_id: id }, order: 'created_at' }), db.one('consult_notes', { eq: { appointment_id: id } }), db.list('documents', { eq: { appointment_id: id }, order: 'created_at' }), db.one('feedback', { eq: { appointment_id: id } })]);
  const conf = sum(recs.filter(r => r.status === 'confirmado'), r => r.amount), sent = sum(recs.filter(r => r.status !== 'recusado'), r => r.amount);
  const open = ['aguardando_pagamento', 'confirmado', 'em_atendimento'].includes(a.status);
  return html`<div class="pagehead"><div class="row"><button class="iconbtn" data-act="back" aria-label="Voltar">${icon('back')}</button><h1>${pname(p)}</h1>${stPill(a)}</div>
    <div class="row">${open ? html`<button class="btn accent" data-act="startCall" data-id="${a.id}">${icon('video')} ${a.status === 'em_atendimento' ? 'Voltar à chamada' : 'Atender agora'}</button>` : ''}</div></div>
    <div class="grid g2 collapse">
      <div class="card"><h2>Sessão</h2><dl class="dl"><dt>Data</dt><dd>${fLong(a.starts_at)}, ${fTime(a.starts_at)}–${fTime(a.ends_at)}</dd><dt>Tipo</dt><dd>${a.type_name || '—'}</dd><dt>Valor</dt><dd>${BRL(a.fee)} · ${PAYMODE[a.pay_mode] || ''}</dd>
        <dt>Termo</dt><dd>${a.consent_at ? 'aceito em ' + fDT(a.consent_at) : 'não registrado (agendada pela equipe)'}</dd>${a.reason ? html`<dt>O que trouxe</dt><dd>${a.reason}</dd>` : ''}${a.waiting_since ? html`<dt>Sala de espera</dt><dd>desde ${fTime(a.waiting_since)}</dd>` : ''}${a.cancel_reason ? html`<dt>Cancelamento</dt><dd>${a.cancel_reason}</dd>` : ''}</dl>
        <div class="row">${open ? html`<button class="btn sm" data-act="apStatus" data-id="${a.id}" data-s="finalizada">${icon('check')} Finalizar</button><button class="btn sm" data-act="apStatus" data-id="${a.id}" data-s="faltou">Marcar falta</button><button class="btn sm danger" data-act="apStatus" data-id="${a.id}" data-s="cancelado">Cancelar</button>${a.series_id ? html`<button class="btn sm danger" data-act="apSeries" data-id="${a.id}">${icon('repeat')} Cancelar esta e as próximas</button>` : ''}` : html`<button class="btn sm" data-act="apReopen" data-id="${a.id}">Reabrir</button>`}</div></div>
      <div class="card"><h2>Paciente</h2><dl class="dl"><dt>WhatsApp</dt><dd>${p?.phone ? html`<a target="_blank" rel="noopener" href="${waLink(p.phone, `Olá, ${p.name.split(' ')[0]}! Aqui é do consultório ${S.clinic.name}.`)}">${fPhone(p.phone)}</a>` : '—'}</dd><dt>E-mail</dt><dd>${p?.email || '—'}</dd><dt>CPF</dt><dd>${fCPF(p?.cpf) || '—'}</dd><dt>Nascimento</dt><dd>${fDate(p?.birth_date) || '—'}</dd></dl><a class="btn sm" href="#/paciente/${a.patient_id}">Abrir ficha</a>
        ${p?.phone && open ? html`<a class="btn sm" target="_blank" rel="noopener" href="${waLink(p.phone, `Olá, ${p.name.split(' ')[0]}! Sua sessão online com ${S.clinic.doctor_name} é em ${fDT(a.starts_at)}. Entre pela sua área do paciente: ${siteUrl('/m/' + S.clinic.slug + '/entrar')}`)}">${icon('wa')} Lembrete</a>` : ''}</div>
    </div>
    ${open ? roomLinkCard(a, p) : ''}
    <div class="card"><div class="row between"><h2>Pagamento</h2><span class="small">${BRL(conf)} confirmado de ${BRL(a.fee)}${a.pay_mode !== 'nenhum' ? ' · mínimo para confirmar: ' + BRL(depositOf(a)) : ''}</span></div>
      ${recs.length ? html`<div class="list">${recs.map(r => html`<div class="li"><span class="grow"><span class="t">${BRL(r.amount)}${r.installment ? ` · ${r.installment}ª parte` : ''}</span><span class="tiny muted">${r.sent_by === 'paciente' ? 'enviado pelo paciente' : 'lançado pela equipe'} · ${fDT(r.created_at)}${r.response ? ' · ' + r.response : ''}</span></span><span class="pill ${r.status === 'confirmado' ? 'ok' : r.status === 'recusado' ? 'bad' : 'warn'}">${r.status}</span><button class="btn sm" data-act="openFile" data-path="${r.file_path}">Ver</button>${r.status !== 'confirmado' ? html`<button class="btn sm ok" data-act="recSet" data-id="${r.id}" data-s="confirmado">Confirmar</button>` : ''}${r.status !== 'recusado' ? html`<button class="btn sm ghost2" data-act="recSet" data-id="${r.id}" data-s="recusado">Recusar</button>` : ''}</div>`)}</div>` : html`<p class="muted small">Nenhum comprovante ainda.</p>`}
      <button class="btn sm" data-act="recStaff" data-id="${a.id}">${icon('up')} Lançar comprovante recebido</button>
      ${a.pay_mode !== 'nenhum' && open ? html`<button class="btn sm ghost2" data-act="apNoPay" data-id="${a.id}">Dispensar pagamento antecipado</button>` : ''}</div>
    <div class="card"><h2>Evolução da sessão</h2><p class="tiny muted">Vai para o prontuário. Só você lê. Salva sozinho.</p><textarea class="in notes" id="apNote" data-id="${a.id}" rows="7" placeholder="Temas trabalhados, intervenções, como a pessoa saiu e o que ficou combinado.">${note?.text || ''}</textarea><div class="tiny muted" id="noteSt"></div></div>
    <div class="card"><div class="row between"><h2>Documentos para o paciente</h2><button class="btn sm primary" data-act="docSend" data-pid="${a.patient_id}" data-aid="${a.id}">${icon('up')} Enviar documento</button></div>
      ${docs.length ? html`<div class="list">${docs.map(d => docRow(d))}</div>` : html`<p class="muted small">O que você enviar aqui aparece na área do paciente.</p>`}</div>
    ${fb ? html`<div class="card"><h2>Avaliação do paciente</h2><p>${'★'.repeat(fb.rating)}${'☆'.repeat(5 - fb.rating)} atendimento${fb.ease ? html` · ${'★'.repeat(fb.ease)} facilidade` : ''}</p>${fb.suggestion ? html`<p class="small">“${fb.suggestion}”</p>` : ''}</div>` : ''}`;
}, { need: 'staff', nav: 'agenda' });
/* link da sala de vídeo para o paciente desta sessão (se não estiver logado, entra e volta direto para a sala) */
const roomLink = a => siteUrl('/sala/' + a.id);
const roomMsg = (a, p) => `Olá${p?.name ? ', ' + p.name.split(' ')[0] : ''}! Este é o link da sua sessão online com ${S.clinic.doctor_name} (${fDT(a.starts_at)}): ${roomLink(a)}\nAbra no horário, permita câmera e microfone e entre na sala. Se pedir login, use o e-mail e a senha do seu cadastro.`;
const roomLinkButtons = (a, p) => html`<button class="btn sm" data-act="copy" data-text="${roomLink(a)}">${icon('copy')} Copiar link</button>${p?.phone ? html`<a class="btn sm accent" target="_blank" rel="noopener" href="${waLink(p.phone, roomMsg(a, p))}">${icon('wa')} Enviar ao paciente</a>` : html`<a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(roomMsg(a, p))}">${icon('wa')} WhatsApp</a>`}`;
const roomLinkCard = (a, p) => html`<div class="card hi"><h2>${icon('video')} Link da sala para o paciente</h2>
  <p class="small muted">Envie para ${p?.name || 'o paciente'} entrar na videochamada desta sessão. O link só funciona para o paciente desta sessão (e para a equipe).</p>
  <div class="row"><input class="in grow" readonly value="${roomLink(a)}" onclick="this.select()">${roomLinkButtons(a, p)}</div></div>`;
const DOCK = KIND;
const docRow = d => html`<div class="li"><span class="fi2">${icon('file')}</span><span class="grow"><span class="t">${d.title}</span><span class="tiny muted">${DOCK[d.kind]} · ${d.uploaded_by === 'paciente' ? 'enviado pelo paciente' : 'enviado ao paciente'} · ${fDT(d.created_at)}</span></span><button class="btn sm" data-act="openFile" data-path="${d.file_path}">Abrir</button><button class="iconbtn" data-act="docDel" data-id="${d.id}" data-path="${d.file_path}" aria-label="Excluir">${icon('trash')}</button></div>`;
document.addEventListener('input', e => {
  if (e.target.id !== 'apNote') return;
  clearTimeout(window.__noteT); const el = e.target; document.getElementById('noteSt').textContent = 'salvando…';
  window.__noteT = setTimeout(async () => { try { await db.upsert('consult_notes', { appointment_id: el.dataset.id, clinic_id: S.clinic.id, text: el.value, updated_at: new Date().toISOString() }, 'appointment_id'); const s = document.getElementById('noteSt'); if (s) s.textContent = (Sync.offline ? 'salvo neste aparelho às ' : 'salvo às ') + fTime(new Date()); } catch (err) { toast(err.message, 'bad'); } }, 800);
});
act('apStatus', async el => {
  const s = el.dataset.s, L = { finalizada: 'Finalizar a sessão?', faltou: 'Marcar que o paciente faltou?', cancelado: 'Cancelar esta sessão? O horário volta a ficar livre.' };
  if (!await confirmBox(L[s], 'Confirmar', s === 'cancelado')) return;
  const patch = { status: s }; if (s === 'finalizada') patch.finished_at = new Date().toISOString(); if (s === 'cancelado') { patch.cancelled_at = new Date().toISOString(); patch.cancel_reason = 'Cancelada pelo consultório'; }
  await db.update('appointments', { id: el.dataset.id }, patch); toast('Pronto.', 'ok'); router();
});
act('apSeries', async el => {
  const a = await db.one('appointments', { eq: { id: el.dataset.id } }), l = await db.list('appointments', { eq: { series_id: a.series_id }, gte: { starts_at: a.starts_at }, in: { status: ['confirmado', 'aguardando_pagamento'] } });
  if (!await confirmBox(`Cancelar ${l.length} ${l.length > 1 ? 'sessões' : 'sessão'} a partir de ${fDate(a.starts_at)}?`, 'Cancelar sessões', true)) return;
  for (const x of l) await db.update('appointments', { id: x.id }, { status: 'cancelado', cancelled_at: new Date().toISOString(), cancel_reason: 'Cancelada pelo consultório' });
  toast('Sessões canceladas.', 'ok'); router();
});
act('apReopen', async el => { await db.update('appointments', { id: el.dataset.id }, { status: 'confirmado', cancelled_at: null, cancel_reason: null, finished_at: null }); router(); });
act('apNoPay', async el => { if (!await confirmBox('Dispensar o pagamento antecipado desta sessão? Ela fica confirmada e não é cancelada automaticamente.', 'Dispensar')) return; await db.update('appointments', { id: el.dataset.id }, { pay_mode: 'nenhum', status: 'confirmado' }); router(); });
act('recSet', async el => {
  let response = null; if (el.dataset.s === 'recusado') { response = await askText('Recusar comprovante', 'Motivo (o paciente vê)', { value: 'Comprovante ilegível ou valor diferente', ok: 'Recusar' }); if (response === null) return; }
  await db.update('receipts', { id: el.dataset.id }, { status: el.dataset.s, response, reviewed_at: new Date().toISOString(), reviewed_by: S.user.id }); toast(el.dataset.s === 'confirmado' ? 'Pagamento confirmado.' : 'Comprovante recusado.', 'ok'); router();
});
act('recStaff', async el => {
  const a = await db.one('appointments', { eq: { id: el.dataset.id } });
  modal('Lançar comprovante', String(html`<form data-form="recStaffSave" class="stack"><input type="hidden" name="id" value="${a.id}">
    <label class="fl">Valor (R$)<input class="in" name="amount" required value="${(Number(a.fee) - 0).toFixed(2).replace('.', ',')}"></label>
    <label class="fl">Parte<select class="in" name="inst"><option value="">Única</option><option value="1">1ª parte</option><option value="2">2ª parte</option></select></label>
    <label class="fl">Arquivo<input class="in" type="file" name="file" accept="image/*,application/pdf" required></label><div class="formerr hidden"></div><button class="btn primary block">Lançar como confirmado</button></form>`));
});
onForm('recStaffSave', async (d, form) => {
  const f = form.querySelector('[name=file]').files[0]; if (!checkFile(f)) return;
  const a = await db.one('appointments', { eq: { id: d.id } }), amount = Number(String(d.amount).replace(/\./g, '').replace(',', '.'));
  const path = `${a.clinic_id}/${a.patient_id}/comprovantes/${uid()}.${fileExt(f)}`; await db.upload('arquivos', path, f);
  await db.insert('receipts', { clinic_id: a.clinic_id, appointment_id: a.id, patient_id: a.patient_id, amount, installment: d.inst ? +d.inst : null, file_path: path, status: 'confirmado', sent_by: 'equipe', reviewed_at: new Date().toISOString(), reviewed_by: S.user.id });
  closeModal(); toast('Comprovante lançado.', 'ok'); router();
});
act('docSend', el => modal('Enviar documento ao paciente', String(html`<form data-form="docSave" class="stack"><input type="hidden" name="pid" value="${el.dataset.pid}"><input type="hidden" name="aid" value="${el.dataset.aid || ''}">
  <label class="fl">Tipo<select class="in" name="kind">${['declaracao', 'atestado', 'relatorio', 'relatorio_multi', 'laudo', 'parecer', 'encaminhamento', 'contrato', 'documento'].map(k => html`<option value="${k}">${DOCK[k]}</option>`)}</select></label>
  <label class="fl">Título<input class="in" name="title" required placeholder="Ex.: Declaração de comparecimento"></label>
  <label class="fl">Arquivo (PDF assinado ou imagem)<input class="in" type="file" name="file" accept="application/pdf,image/*" required></label>
  <p class="tiny muted">Envie o PDF já assinado (certificado digital ou gov.br). Laudo e relatório: o CFP orienta entregar numa conversa de devolutiva.</p>
  <div class="formerr hidden"></div><button class="btn primary block">Enviar para a área do paciente</button></form>`)));
onForm('docSave', async (d, form) => {
  const f = form.querySelector('[name=file]').files[0]; if (!checkFile(f, 25)) return;
  const path = `${S.clinic.id}/${d.pid}/documentos/${uid()}.${fileExt(f)}`; await db.upload('arquivos', path, f);
  await db.insert('documents', { clinic_id: S.clinic.id, patient_id: d.pid, appointment_id: d.aid || null, title: d.title, kind: d.kind, file_path: path, uploaded_by: 'psicologo' });
  closeModal(); toast('Documento disponível na área do paciente.', 'ok'); router();
});
act('docDel', async el => { if (!await confirmBox('Excluir este documento? O paciente deixa de ver.', 'Excluir', true)) return; await db.remove('documents', { id: el.dataset.id }); await db.delFile('arquivos', el.dataset.path); router(); });

/* ---------- pacientes ---------- */
route('/pacientes', async (_, q) => {
  const busca = (q.get('q') || '').trim();
  const list = await db.list('patients', { eq: { clinic_id: S.clinic.id }, order: 'name', ...(busca ? { or: `(name.ilike.*${busca.replace(/[,()*]/g, '')}*,social_name.ilike.*${busca.replace(/[,()*]/g, '')}*,phone.ilike.*${onlyDigits(busca) || 'x'}*,cpf.ilike.*${onlyDigits(busca) || 'x'}*)` } : {}), limit: 300 });
  return html`<div class="pagehead"><h1>Pacientes</h1><button class="btn primary" data-act="patNew">${icon('plus')} Novo paciente</button></div>
    <div class="card"><form class="row" onsubmit="event.preventDefault();location.hash='#/pacientes?q='+encodeURIComponent(this.q.value)"><input class="in grow" name="q" placeholder="Buscar por nome, CPF ou telefone" value="${busca}"><button class="btn">${icon('search')}</button></form>
    ${list.length ? html`<div class="list">${list.map(p => html`<a class="li" href="#/paciente/${p.id}"><span class="av">${initials(pname(p))}</span><span class="grow"><span class="t">${pname(p)}</span><span class="tiny muted">${fPhone(p.phone)}</span></span>${p.validated_at ? '' : html`<span class="pill warn">aguardando validação</span>`}${icon('chev')}</a>`)}</div>` : html`<div class="empty">${icon('users')}<div>${busca ? 'Nenhum paciente encontrado.' : 'Os pacientes aparecem aqui assim que agendarem pela sua página.'}</div></div>`}</div>`;
}, { need: 'staff' });

act('patNew', () => modal('Cadastrar novo paciente', String(html`<form data-form="patNewSave" class="stack">
  <label class="fl">Nome completo<input class="in" name="name" required></label>
  <div class="grid g2 collapse"><label class="fl">CPF<input class="in" name="cpf" required inputmode="numeric"></label><label class="fl">Data de nascimento<input class="in" type="date" name="birth" required></label>
  <label class="fl">Celular com WhatsApp<input class="in" name="phone" required inputmode="tel"></label><label class="fl">E-mail<input class="in" type="email" name="email" required></label>${extraFields()}</div>
  <p class="small muted">${icon('send')} Assim que você salvar, o paciente recebe um <b>link de validação</b> por e-mail, e você envia o mesmo link pelo WhatsApp com um toque. Pelo link ele confirma os dados e cria a própria senha.</p>
  <div class="formerr hidden"></div><button class="btn primary block">Cadastrar e enviar link</button></form>`)));
onForm('patNewSave', async d => {
  if (!cpfValid(d.cpf)) throw new Error('CPF inválido.');
  if (onlyDigits(d.phone).length < 10) throw new Error('Informe o celular com DDD.');
  const x = extraOf(d);
  if (!navigator.onLine || Sync.offline) { /* sem internet: a ficha nasce no aparelho; o link de acesso é enviado depois, pela própria ficha */
    const cpf = onlyDigits(d.cpf); if ((await db.list('patients', { eq: { clinic_id: S.clinic.id, cpf }, limit: 1 })).length) throw new Error('Já existe um paciente com esse CPF neste consultório.');
    const p = await db.insert('patients', { clinic_id: S.clinic.id, name: d.name.trim(), cpf, birth_date: d.birth, phone: onlyDigits(d.phone), email: d.email.trim().toLowerCase(), ...Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v || null])) });
    closeModal(); toast('Paciente salvo neste aparelho. Quando a internet voltar, toque em “Enviar link” na ficha.', 'ok'); go('#/paciente/' + p.id); return;
  }
  const r = await db.fn('conta', { action: 'criar_paciente', clinic_id: S.clinic.id, name: d.name, cpf: d.cpf, birth_date: d.birth, phone: d.phone, email: d.email, ...x });
  closeModal();
  inviteResult({ id: r.patient_id, name: d.name, phone: onlyDigits(d.phone), email: d.email }, r);
});
function inviteResult(p, r) {
  const first = p.name.split(' ')[0];
  const msg = r.linked
    ? `Olá, ${first}! O consultório ${S.clinic.name} adicionou você aos pacientes. Entre com o e-mail e a senha que você já usa no ${SYS.system_name}: ${r.link}`
    : `Olá, ${first}! Aqui é do consultório ${S.clinic.name}. Fizemos o seu cadastro para atendimento online. Para validar e criar sua senha, acesse: ${r.link}\n(O link vale por 7 dias.)`;
  const mail = `mailto:${p.email}?subject=${encodeURIComponent(S.clinic.name + ': valide seu cadastro no ' + SYS.system_name)}&body=${encodeURIComponent(msg)}`;
  modal(r.linked ? 'Paciente ligado à conta' : 'Link de validação pronto', String(html`
    <p><b>${p.name}</b> ${r.linked ? 'já tinha conta aqui e foi ligado ao seu consultório.' : 'foi cadastrado. Falta ele validar pelo link.'}</p>
    <div class="list">
      <div class="li"><span class="fi2">${icon('send')}</span><span class="grow"><span class="t">E-mail</span><span class="tiny ${r.email_sent ? 'ok-t' : 'warn-t'}">${r.email_sent ? 'enviado automaticamente para ' + p.email : 'envio automático ainda não configurado'}</span></span>${r.email_sent ? icon('check') : html`<a class="btn sm" href="${mail}">Enviar pelo meu e-mail</a>`}</div>
      <div class="li"><span class="fi2">${icon('wa')}</span><span class="grow"><span class="t">WhatsApp</span><span class="tiny muted">${fPhone(p.phone)}</span></span><a class="btn sm accent" target="_blank" rel="noopener" href="${waLink(p.phone, msg)}">Enviar pelo WhatsApp</a></div>
    </div>
    <div class="pix" style="margin-top:12px"><span class="tiny" style="word-break:break-all">${r.link}</span><button class="btn sm" data-act="copy" data-text="${r.link}">${icon('copy')} Copiar</button></div>
    <a class="btn block" href="#/paciente/${p.id}" data-act="closeModal">Abrir ficha do paciente</a>`));
}
act('patInvite', async el => {
  const p = await db.one('patients', { eq: { id: el.dataset.id } });
  const r = await db.fn('conta', { action: 'reenviar_convite', patient_id: p.id });
  inviteResult(p, r); router();
});
act('patEdit', async el => {
  const p = await db.one('patients', { eq: { id: el.dataset.id } });
  modal('Editar paciente', String(html`<form data-form="patSave" class="stack"><input type="hidden" name="id" value="${p.id}">
    <label class="fl">Nome<input class="in" name="name" required value="${p.name}"></label><div class="grid g2 collapse"><label class="fl">WhatsApp<input class="in" name="phone" value="${fPhone(p.phone)}"></label><label class="fl">CPF<input class="in" name="cpf" value="${fCPF(p.cpf)}"></label>
    <label class="fl">Nascimento<input class="in" type="date" name="birth_date" value="${p.birth_date || ''}"></label><label class="fl">E-mail${p.user_id ? ' (login do paciente)' : ''}<input class="in" name="email" type="email" value="${p.email || ''}" ${p.user_id ? 'readonly' : ''}></label></div>
    <div class="grid g2 collapse">${extraFields(p)}</div>
    <label class="fl">Observações administrativas<textarea class="in" name="notes" rows="2">${p.notes || ''}</textarea></label><div class="formerr hidden"></div><button class="btn primary block">Salvar</button></form>`));
});
onForm('patSave', async d => { await db.update('patients', { id: d.id }, { name: d.name.trim(), phone: onlyDigits(d.phone) || null, cpf: onlyDigits(d.cpf) || null, birth_date: d.birth_date || null, email: d.email || null, notes: d.notes || null, ...Object.fromEntries(Object.entries(extraOf(d)).map(([k, v]) => [k, v || null])) }); closeModal(); toast('Salvo.', 'ok'); router(); });
act('patPw', async el => {
  const pw = await askText('Nova senha do paciente', 'Nova senha (mín. 8 caracteres)', { value: 'Psi' + Math.random().toString(36).slice(2, 8) + '!', ok: 'Definir senha' }); if (!pw) return;
  await db.fn('conta', { action: 'definir_senha', patient_id: el.dataset.id, password: pw });
  const p = await db.one('patients', { eq: { id: el.dataset.id } });
  modal('Senha definida', String(html`<p>Nova senha de <b>${p.name}</b>: <code>${pw}</code></p>${p.phone ? html`<a class="btn primary block" target="_blank" rel="noopener" href="${waLink(p.phone, `Olá, ${p.name.split(' ')[0]}! Sua nova senha da área do paciente (${S.clinic.name}) é: ${pw}\nEntre em ${siteUrl('/m/' + S.clinic.slug + '/entrar')} com o e-mail ${p.email}.`)}">${icon('wa')} Enviar pelo WhatsApp</a>` : ''}`));
});

/* ---------- financeiro ---------- */
route('/financeiro', async (_, q) => {
  const mo = q.get('m') || ymd(new Date()).slice(0, 7), [y, m] = mo.split('-').map(Number);
  const from = new Date(y, m - 1, 1), to = new Date(y, m, 1);
  const [pend, monthRec, monthAp] = await Promise.all([
    db.list('receipts', { eq: { clinic_id: S.clinic.id, status: 'enviado' }, order: 'created_at' }),
    db.list('receipts', { eq: { clinic_id: S.clinic.id, status: 'confirmado' }, gte: { created_at: from.toISOString() }, lt: { created_at: to.toISOString() } }),
    db.list('appointments', { eq: { clinic_id: S.clinic.id }, gte: { starts_at: from.toISOString() }, lt: { starts_at: to.toISOString() }, select: 'id,status,fee' }),
  ]);
  const pm = await pmap(pend.map(r => r.patient_id));
  const prev = ymd(new Date(y, m - 2, 1)).slice(0, 7), next = ymd(new Date(y, m, 1)).slice(0, 7);
  return html`<div class="pagehead"><h1>Financeiro</h1></div>
    <div class="card"><h2>Comprovantes para conferir (${pend.length})</h2>${pend.length ? html`<div class="list">${pend.map(r => html`<div class="li"><span class="grow"><a class="t" href="#/consulta/${r.appointment_id}">${pm[r.patient_id]?.name || ''}</a><span class="tiny muted">${BRL(r.amount)}${r.installment ? ` · ${r.installment}ª parte` : ''} · ${fDT(r.created_at)}</span></span><button class="btn sm" data-act="openFile" data-path="${r.file_path}">Ver</button><button class="btn sm ok" data-act="recSet" data-id="${r.id}" data-s="confirmado">Confirmar</button><button class="btn sm ghost2" data-act="recSet" data-id="${r.id}" data-s="recusado">Recusar</button></div>`)}</div>` : html`<p class="muted small">Tudo conferido.</p>`}</div>
    <div class="card"><div class="weeknav"><a class="btn sm" href="#/financeiro?m=${prev}">${icon('chevl')}</a><b>${from.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</b><a class="btn sm" href="#/financeiro?m=${next}">${icon('chev')}</a></div>
      <div class="grid g4"><div class="kpi"><div class="l">Recebido (confirmado)</div><div class="v">${BRL(sum(monthRec, r => r.amount))}</div></div><div class="kpi"><div class="l">Sessões finalizadas</div><div class="v">${monthAp.filter(a => a.status === 'finalizada').length}</div></div><div class="kpi"><div class="l">Canceladas</div><div class="v">${monthAp.filter(a => a.status === 'cancelado').length}</div></div><div class="kpi"><div class="l">Faltas</div><div class="v">${monthAp.filter(a => a.status === 'faltou').length}</div></div></div></div>`;
}, { need: 'staff' });

/* ---------- avaliações ---------- */
route('/avaliacoes', async () => {
  const fb = await db.list('feedback', { eq: { clinic_id: S.clinic.id }, order: 'created_at.desc', limit: 200 });
  const avg = fb.length ? (sum(fb, f => f.rating) / fb.length).toFixed(1).replace('.', ',') : '—';
  return html`<div class="pagehead"><h1>Pesquisa de atendimento</h1></div>
    <div class="grid g2" style="margin-bottom:14px"><div class="card kpi"><div class="l">Nota média</div><div class="v">${avg}</div></div><div class="card kpi"><div class="l">Respostas</div><div class="v">${fb.length}</div></div></div>
    <div class="card">${fb.length ? html`<div class="list">${fb.map(f => html`<a class="li" href="#/consulta/${f.appointment_id}"><span class="grow"><span class="t stars-t">${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)}</span><span class="small">${f.suggestion || ''}</span><span class="tiny muted">${fDT(f.created_at)}${f.ease ? ' · facilidade ' + f.ease + '/5' : ''}</span></span></a>`)}</div>` : html`<div class="empty">${icon('star')}<div>As avaliações aparecem aqui depois das sessões finalizadas.</div></div>`}</div>`;
}, { need: 'staff' });
