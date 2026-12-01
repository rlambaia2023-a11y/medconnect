/* ===== ConsultaOn · área do paciente ===== */
const roomOpen = a => ['confirmado', 'em_atendimento'].includes(a.status) && Date.now() >= +new Date(a.starts_at) - 30 * 60000 && Date.now() <= +new Date(a.ends_at) + 30 * 60000;

route('/minha-area', async (_, q) => {
  if (isStaff()) { go('#/painel'); return ''; }
  if (!S.patients.length) {
    return html`<div class="card center"><h1>Olá, ${S.user.user_metadata?.name?.split(' ')[0] || ''}!</h1><p class="muted">Você ainda não tem consultas. Use o link de agendamento enviado pelo seu médico para marcar a primeira.</p>${S.master ? html`<a class="btn primary" href="#/master">Ir ao painel master</a>` : ''}</div>`;
  }
  const pids = S.patients.map(p => p.id), cids = [...new Set(S.patients.map(p => p.clinic_id))];
  const [clinics, appts, recs, docs, fbs] = await Promise.all([
    db.list('clinics', { in: { id: cids } }),
    db.list('appointments', { in: { patient_id: pids }, order: 'starts_at.desc', limit: 60 }),
    db.list('receipts', { in: { patient_id: pids }, order: 'created_at' }),
    db.list('documents', { in: { patient_id: pids }, order: 'created_at.desc' }),
    db.list('feedback', { select: 'appointment_id' }),
  ]);
  const cm = Object.fromEntries(clinics.map(c => [c.id, c]));
  if (clinics.length === 1) applyBrand(clinics[0]);
  const fbSet = new Set(fbs.map(f => f.appointment_id));
  const now = Date.now();
  const upcoming = appts.filter(a => ['aguardando_pagamento', 'confirmado', 'em_atendimento'].includes(a.status) && +new Date(a.ends_at) + 30 * 60000 >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const past = appts.filter(a => !upcoming.includes(a));
  after(() => { clearInterval(window.__patT); window.__patT = setInterval(() => { if (location.hash.startsWith('#/minha-area') && !document.getElementById('modal')) router(); else if (!location.hash.startsWith('#/minha-area')) clearInterval(window.__patT); }, 45000); });

  const apCard = a => {
    const c = cm[a.clinic_id] || {}, rs = recs.filter(r => r.appointment_id === a.id);
    const sent = sum(rs.filter(r => r.status !== 'recusado'), r => r.amount), conf = sum(rs.filter(r => r.status === 'confirmado'), r => r.amount);
    const fee = Number(a.fee), falta = Math.max(0, fee - sent);
    const live = ['aguardando_pagamento', 'confirmado'].includes(a.status);
    const due1 = new Date(+new Date(a.starts_at) - (c.first_due_hours || 24) * 3600000), due2 = new Date(+new Date(a.starts_at) - (c.second_due_min || 30) * 60000);
    return html`<div class="card appt ${q.get('nova') === a.id ? 'flash' : ''}">
      <div class="row between"><div><div class="small muted">${c.name}</div><h3>${a.type_name || 'Consulta online'}</h3><div><b>${fLong(a.starts_at)} às ${fTime(a.starts_at)}</b></div></div>${stPill(a)}</div>
      ${a.pay_mode !== 'nenhum' && fee > 0 && live ? html`<div class="paybox">
          <div class="row between"><b>Pagamento · ${BRL(fee)}</b><span class="small">${BRL(conf)} confirmado · ${BRL(sent - conf)} em análise</span></div>
          ${falta > 0 ? html`<p class="small">${a.pay_mode === 'metade' ? html`1ª parte (${BRL(fee / 2)}) até <b>${fDT(due1)}</b> · 2ª parte (${BRL(fee / 2)}) até <b>${fDT(due2)}</b>` : html`Valor integral até <b>${fDT(due1)}</b>`}</p>
            ${c.pix_key ? html`<div class="pix"><span>PIX: <b>${c.pix_key}</b>${c.pix_holder ? ' · ' + c.pix_holder : ''}</span><button class="btn sm" data-act="copy" data-text="${c.pix_key}">${icon('copy')} Copiar chave</button></div>` : ''}
            ${c.pay_instructions ? html`<p class="tiny muted">${c.pay_instructions}</p>` : ''}
            <button class="btn primary sm" data-act="pReceipt" data-id="${a.id}" data-fee="${fee}" data-sent="${sent}" data-mode="${a.pay_mode}">${icon('up')} Anexar comprovante</button>
            ${c.auto_cancel ? html`<p class="tiny warn-t">Sem comprovante, a consulta é cancelada automaticamente ${c.auto_cancel_min} min antes.</p>` : ''}` : html`<p class="small ok-t">${icon('check')} Comprovantes enviados${sent > conf ? ' — aguardando a conferência do consultório' : ''}.</p>`}
          ${rs.length ? html`<div class="list tight">${rs.map(r => html`<div class="li"><span class="grow small">${BRL(r.amount)}${r.installment ? ` · ${r.installment}ª parte` : ''} · ${fDate(r.created_at)}${r.response ? ' · ' + r.response : ''}</span><span class="pill ${r.status === 'confirmado' ? 'ok' : r.status === 'recusado' ? 'bad' : 'warn'}">${r.status === 'enviado' ? 'em análise' : r.status}</span><button class="btn sm ghost2" data-act="openFile" data-path="${r.file_path}">ver</button></div>`)}</div>` : ''}
        </div>` : ''}
      <div class="row">
        ${roomOpen(a) ? html`<button class="btn primary" data-act="pEnter" data-id="${a.id}">${icon('video')} Entrar na consulta</button>` : live && a.status === 'confirmado' ? html`<span class="small muted">${icon('video')} O botão “Entrar na consulta” aparece 30 min antes.</span>` : ''}
        ${live && +new Date(a.starts_at) - now > 2 * 3600000 ? html`<button class="btn sm ghost2" data-act="pCancel" data-id="${a.id}">Cancelar</button>` : ''}
        ${c.whatsapp ? html`<a class="btn sm ghost2" target="_blank" rel="noopener" href="${waLink(c.whatsapp, `Olá! Sobre minha consulta de ${fDT(a.starts_at)}.`)}">${icon('wa')} Falar com o consultório</a>` : ''}
        ${a.status === 'finalizada' && !fbSet.has(a.id) ? html`<button class="btn sm accent" data-act="pFeedback" data-id="${a.id}">${icon('star')} Avaliar atendimento</button>` : ''}
      </div>
      ${a.cancel_reason && a.status === 'cancelado' ? html`<p class="tiny muted">${a.cancel_reason}</p>` : ''}
    </div>`;
  };
  return html`<div class="pagehead"><h1>Minha área</h1><button class="btn sm" data-act="pProfile">${icon('user')} Meus dados</button></div>
    ${upcoming.length ? html`<h2 class="sect">Próximas consultas</h2>${upcoming.map(apCard)}` : html`<div class="card muted">Nenhuma consulta marcada.${clinics.map(c => html` <a href="#/m/${c.slug}">Agendar com ${c.doctor_name}</a>`)}</div>`}
    <h2 class="sect">Documentos e exames</h2>
    <div class="card">
      ${docs.length ? html`<div class="list">${docs.map(d => html`<div class="li"><span class="fi2">${icon('file')}</span><span class="grow"><span class="t">${d.title}</span><span class="tiny muted">${d.uploaded_by === 'paciente' ? 'enviado por você' : 'enviado pelo consultório · ' + (cm[d.clinic_id]?.name || '')} · ${fDate(d.created_at)}</span></span><button class="btn sm" data-act="openFile" data-path="${d.file_path}">${icon('down')} Abrir</button>${d.uploaded_by === 'paciente' ? html`<button class="iconbtn" data-act="pDelDoc" data-id="${d.id}" data-path="${d.file_path}" aria-label="Excluir">${icon('trash')}</button>` : ''}</div>`)}</div>` : html`<p class="muted small">Receitas, atestados e pedidos que o médico enviar aparecem aqui.</p>`}
      <div class="row" style="margin-top:10px">${S.patients.map(p => html`<button class="btn sm" data-act="pExam" data-pid="${p.id}" data-cid="${p.clinic_id}">${icon('up')} Enviar exame${S.patients.length > 1 ? ' · ' + (cm[p.clinic_id]?.doctor_name || '') : ''}</button>`)}</div>
    </div>
    ${past.length ? html`<h2 class="sect">Histórico</h2><div class="card"><div class="list">${past.map(a => html`<div class="li"><span class="grow"><span class="t">${a.type_name || 'Consulta'} · ${fDT(a.starts_at)}</span><span class="tiny muted">${cm[a.clinic_id]?.name || ''}</span></span>${stPill(a)}${a.status === 'finalizada' && !fbSet.has(a.id) ? html`<button class="btn sm accent" data-act="pFeedback" data-id="${a.id}">Avaliar</button>` : ''}</div>`)}</div></div>` : ''}`;
}, { need: 'user' });

act('pEnter', async el => { try { await db.rpc('patient_action', { p_appt: el.dataset.id, p_action: 'esperar' }); } catch (e) { if (!/abre|pagamento/.test(e.message)) throw e; toast(e.message, 'bad'); return; } go('#/sala/' + el.dataset.id); });
act('pCancel', async el => { if (!await confirmBox('Cancelar esta consulta? Valores já pagos seguem a política do consultório.', 'Cancelar consulta', true)) return; await db.rpc('patient_action', { p_appt: el.dataset.id, p_action: 'cancelar' }); toast('Consulta cancelada.', 'ok'); router(); });
act('pReceipt', async el => {
  const fee = +el.dataset.fee, sent = +el.dataset.sent, half = el.dataset.mode === 'metade';
  const inst = half ? (sent + 0.001 >= fee / 2 ? 2 : 1) : null, sug = half ? fee / 2 : Math.max(0, fee - sent);
  const m = modal('Anexar comprovante', String(html`<form data-form="pReceiptSave" class="stack"><input type="hidden" name="id" value="${el.dataset.id}"><input type="hidden" name="inst" value="${inst || ''}">
    ${half ? html`<p class="small">Este comprovante é da <b>${inst}ª parte</b>.</p>` : ''}
    <label class="fl">Valor pago (R$)<input class="in" name="amount" inputmode="decimal" required value="${sug.toFixed(2).replace('.', ',')}"></label>
    <label class="fl">Arquivo (foto ou PDF)<input class="in" name="file" type="file" accept="image/*,application/pdf" required></label>
    <div class="formerr hidden"></div><button class="btn primary block">Enviar comprovante</button></form>`));
});
onForm('pReceiptSave', async (d, form) => {
  const f = form.querySelector('[name=file]').files[0]; if (!checkFile(f)) return;
  const amount = Number(String(d.amount).replace(/\./g, '').replace(',', '.')); if (!(amount > 0)) throw new Error('Informe o valor pago.');
  const a = await db.one('appointments', { eq: { id: d.id } });
  const path = `${a.clinic_id}/${a.patient_id}/comprovantes/${uid()}.${fileExt(f)}`;
  await db.upload('arquivos', path, f);
  await db.insert('receipts', { clinic_id: a.clinic_id, appointment_id: a.id, patient_id: a.patient_id, installment: d.inst ? +d.inst : null, amount, file_path: path });
  closeModal(); toast('Comprovante enviado! O consultório vai conferir.', 'ok'); router();
});
act('pExam', async el => {
  const m = modal('Enviar exame', String(html`<form data-form="pExamSave" class="stack"><input type="hidden" name="pid" value="${el.dataset.pid}"><input type="hidden" name="cid" value="${el.dataset.cid}">
    <label class="fl">Nome do exame<input class="in" name="title" required placeholder="Ex.: Hemograma de 10/11"></label>
    <label class="fl">Arquivo (foto ou PDF)<input class="in" name="file" type="file" accept="image/*,application/pdf" required></label>
    <div class="formerr hidden"></div><button class="btn primary block">Enviar</button></form>`));
});
onForm('pExamSave', async (d, form) => {
  const f = form.querySelector('[name=file]').files[0]; if (!checkFile(f, 25)) return;
  const path = `${d.cid}/${d.pid}/exames/${uid()}.${fileExt(f)}`;
  await db.upload('arquivos', path, f);
  await db.insert('documents', { clinic_id: d.cid, patient_id: d.pid, title: d.title, kind: 'exame_paciente', file_path: path, uploaded_by: 'paciente' });
  closeModal(); toast('Exame enviado ao consultório.', 'ok'); router();
});
act('pDelDoc', async el => { if (!await confirmBox('Excluir este exame?', 'Excluir', true)) return; await db.remove('documents', { id: el.dataset.id }); await db.delFile('arquivos', el.dataset.path); router(); });
act('pFeedback', el => feedbackModal(el.dataset.id));
function feedbackModal(id) {
  const stars = n => html`<div class="stars" data-name="${n}">${[1, 2, 3, 4, 5].map(i => html`<button type="button" class="st" data-v="${i}">★</button>`)}<input type="hidden" name="${n}"></div>`;
  const m = modal('Pesquisa de atendimento', String(html`<form data-form="fbSave" class="stack"><input type="hidden" name="id" value="${id}">
    <label class="fl">1. Que nota você dá para o atendimento?${stars('rating')}</label>
    <label class="fl">2. Foi fácil agendar, pagar e entrar na consulta?${stars('ease')}</label>
    <label class="fl">3. O que podemos melhorar? (opcional)<textarea class="in" name="suggestion" rows="3"></textarea></label>
    <div class="formerr hidden"></div><button class="btn primary block">Enviar avaliação</button></form>`));
  m.querySelectorAll('.stars').forEach(s => s.querySelectorAll('.st').forEach(b => b.onclick = () => { s.querySelector('input').value = b.dataset.v; s.querySelectorAll('.st').forEach(x => x.classList.toggle('on', +x.dataset.v <= +b.dataset.v)); }));
}
onForm('fbSave', async d => { if (!d.rating) throw new Error('Escolha uma nota de 1 a 5.'); await db.rpc('send_feedback', { p_appt: d.id, p_rating: +d.rating, p_ease: d.ease ? +d.ease : null, p_suggestion: d.suggestion || null }); closeModal(); toast('Obrigado pela avaliação!', 'ok'); if (location.hash.startsWith('#/minha-area')) router(); else go('#/minha-area'); });
act('pProfile', () => {
  const p = S.patients[0];
  modal('Meus dados', String(html`<form data-form="pProfileSave" class="stack">
    <label class="fl">Nome completo<input class="in" name="name" required value="${p.name}"></label>
    <label class="fl">Celular com WhatsApp<input class="in" name="phone" required value="${fPhone(p.phone)}"></label>
    <p class="small muted">E-mail de acesso: ${S.user.email} · CPF: ${fCPF(p.cpf)}</p>
    <div class="formerr hidden"></div><button class="btn primary block">Salvar</button></form>
    <hr><form data-form="pPassword" class="stack"><h3>Trocar senha</h3><label class="fl">Nova senha (mín. 8)<input class="in" name="password" type="password" minlength="8" required></label><div class="formerr hidden"></div><button class="btn block">Trocar senha</button></form>`));
});
onForm('pProfileSave', async d => { if (onlyDigits(d.phone).length < 10) throw new Error('Informe o celular com DDD.'); for (const p of S.patients) await db.update('patients', { id: p.id }, { name: d.name.trim(), phone: onlyDigits(d.phone) }); await loadSession(true); closeModal(); toast('Dados salvos.', 'ok'); router(); });
onForm('pPassword', async d => { await db.req('/auth/v1/user', { method: 'PUT', body: { password: d.password } }); closeModal(); toast('Senha trocada.', 'ok'); });
