/* ===== PsiCuidar · cadastro completo do paciente: psicólogo (novo e editar) e administração (só cadastrar, sem ver depois) ===== */
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const ESCOL = ['Não alfabetizado(a)', 'Fundamental incompleto', 'Fundamental completo', 'Médio incompleto', 'Médio completo', 'Superior incompleto', 'Superior completo', 'Pós-graduação'];
const ESTCIV = ['Solteiro(a)', 'Casado(a)', 'União estável', 'Separado(a) ou divorciado(a)', 'Viúvo(a)'];
const GENERO = ['Mulher', 'Homem', 'Mulher trans', 'Homem trans', 'Não binário', 'Prefere não dizer'];
const PERFIL_PAC = ['gender', 'marital_status', 'occupation', 'education', 'address', 'district', 'city', 'uf', 'referral', 'notes'];
const optl = (l, v) => html`<option value="">Não informado</option>${[...l, ...(v && !l.includes(v) ? [v] : [])].map(x => html`<option value="${x}" ${x === v ? 'selected' : ''}>${x}</option>`)}`;
function patientForm(p = {}, { form, psis = null, novo = true } = {}) {
  const req = raw(novo ? '<i class="req" aria-hidden="true">*</i>' : '');
  return html`<form data-form="${form}" class="patform" novalidate>${p.id ? html`<input type="hidden" name="id" value="${p.id}">` : ''}
    <p class="small muted">${novo ? html`Os campos com ${req} são obrigatórios. O resto pode ficar para depois.` : 'Só o nome é obrigatório aqui. Os outros campos são conferidos quando preenchidos.'}</p>
    ${psis ? html`<section class="card"><h2>Quem vai atender</h2><label class="fl"><span>Psicólogo(a) ${req}</span><select class="in" name="clinic_id" required><option value="">Escolha</option>${psis.map(c => html`<option value="${c.id}">${c.doctor_name}${c.council ? ' · ' + c.council : ''}</option>`)}</select></label></section>` : ''}
    <section class="card"><h2>${icon('user')} Identificação</h2><div class="grid g2 collapse">
      <label class="fl span2"><span>Nome completo ${req}</span><input class="in" name="name" required autocomplete="off" value="${p.name || ''}"></label>
      <label class="fl">Nome social<input class="in" name="social_name" value="${p.social_name || ''}"></label>
      <label class="fl"><span>CPF ${req}</span><input class="in" name="cpf" required inputmode="numeric" placeholder="000.000.000-00" value="${fCPF(p.cpf || '')}"></label>
      <label class="fl"><span>Data de nascimento ${req}</span><input class="in" type="date" name="birth_date" required max="${ymd(new Date())}" value="${p.birth_date || ''}"></label>
      <label class="fl">Gênero<select class="in" name="gender">${optl(GENERO, p.gender)}</select></label>
      <label class="fl">Estado civil<select class="in" name="marital_status">${optl(ESTCIV, p.marital_status)}</select></label>
      <label class="fl">Escolaridade<select class="in" name="education">${optl(ESCOL, p.education)}</select></label>
      <label class="fl span2">Profissão ou ocupação<input class="in" name="occupation" maxlength="120" value="${p.occupation || ''}"></label></div>
      <fieldset class="guardian ${isMinor(p.birth_date) ? '' : 'hidden'}" style="margin-top:14px"><legend>Responsável legal (paciente menor de 18 anos)</legend><div class="grid g2 collapse">
        <label class="fl span2"><span>Nome completo do responsável ${req}</span><input class="in" name="guardian_name" value="${p.guardian_name || ''}"></label>
        <label class="fl"><span>CPF do responsável ${req}</span><input class="in" name="guardian_cpf" inputmode="numeric" value="${fCPF(p.guardian_cpf || '')}"></label>
        <label class="fl"><span>Telefone do responsável ${req}</span><input class="in" name="guardian_phone" inputmode="tel" value="${fPhone(p.guardian_phone || '')}"></label></div></fieldset></section>
    <section class="card"><h2>${icon('phone')} Contato</h2><div class="grid g2 collapse">
      <label class="fl"><span>Celular com WhatsApp ${req}</span><input class="in" name="phone" required inputmode="tel" placeholder="(75) 99999-9999" value="${fPhone(p.phone || '')}"></label>
      <label class="fl"><span>E-mail ${novo ? raw('<i class="req mailreq">*</i>') : ''}</span><input class="in" type="email" name="email" value="${p.email || ''}"></label>
      <label class="fl">CEP<input class="in" name="cep" inputmode="numeric" maxlength="9" placeholder="00000-000" value="${(p.cep || '').replace(/^(\d{5})(\d{3})$/, '$1-$2')}"></label>
      <label class="fl">Endereço e número<input class="in" name="address" maxlength="200" value="${p.address || ''}"></label>
      <label class="fl">Bairro<input class="in" name="district" maxlength="100" value="${p.district || ''}"></label>
      <div class="grid cityuf"><label class="fl">Cidade<input class="in" name="city" maxlength="100" value="${p.city || ''}"></label><label class="fl">Estado<select class="in" name="uf"><option value="">UF</option>${UFS.map(u => html`<option ${p.uf === u ? 'selected' : ''}>${u}</option>`)}</select></label></div></div></section>
    <section class="card"><h2>${icon('heart')} Segurança no atendimento online</h2><p class="small muted">Se acontecer uma urgência durante a sessão, é com isto que o(a) psicólogo(a) consegue agir.</p><div class="grid g2 collapse">
      <label class="fl"><span>Contato de emergência ${req}</span><input class="in" name="emergency_name" required placeholder="Nome e parentesco" value="${p.emergency_name || ''}"></label>
      <label class="fl"><span>Telefone do contato ${req}</span><input class="in" name="emergency_phone" required inputmode="tel" value="${fPhone(p.emergency_phone || '')}"></label>
      <label class="fl span2"><span>De qual cidade vai fazer as sessões ${req}</span><input class="in" name="session_city" required placeholder="Cidade e estado" value="${p.session_city || ''}"></label></div></section>
    <section class="card"><h2>${icon('note')} Outras informações</h2><div class="grid g2 collapse">
      <label class="fl span2">Como chegou até aqui<input class="in" name="referral" maxlength="120" placeholder="Ex.: indicação, Instagram, encaminhamento médico" value="${p.referral || ''}"></label>
      <label class="fl span2">Observações do cadastro<textarea class="in" name="notes" rows="3" maxlength="2000" placeholder="Ex.: melhor horário para contato">${p.notes || ''}</textarea></label></div><p class="tiny muted">Não escreva informação clínica aqui. Ela vai na anamnese e no prontuário.</p></section>
    ${novo ? html`<section class="card hi"><h2>${icon('send')} Acesso do paciente</h2><label class="chk"><input type="checkbox" name="acesso" checked> Preparar agora o acesso do paciente à área dele</label>
      <p class="small muted">${psis ? 'O link de acesso é enviado por quem vai atender. O(a) psicólogo(a) recebe um aviso assim que você salvar.' : 'Ao salvar, aparece o link para você mandar pelo WhatsApp. Com ele, o paciente confere os dados, cria a senha e entra na sala. Precisa de e-mail.'}</p></section>` : ''}
    <div class="formerr hidden" role="alert"></div>
    <div class="row formbar"><button class="btn primary lg">${icon('check')} ${novo ? 'Cadastrar paciente' : 'Salvar alterações'}</button><a class="btn lg" href="${psis ? '#/master' : p.id ? '#/paciente/' + p.id : '#/pacientes'}">Cancelar</a></div></form>`;
}
document.addEventListener('change', e => { if (e.target.name !== 'acesso') return; const r = e.target.form.querySelector('.mailreq'); if (r) r.hidden = !e.target.checked; });
document.addEventListener('input', e => {
  const el = e.target; if (!el.closest?.('.patform')) return; const fim = el.selectionStart === el.value.length; if (!fim) return;
  const d = onlyDigits(el.value);
  if (['cpf', 'guardian_cpf'].includes(el.name)) el.value = d.slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  if (['phone', 'emergency_phone', 'guardian_phone'].includes(el.name)) { const x = d.slice(0, 11); el.value = x.length > 2 ? `(${x.slice(0, 2)}) ${x.length > 6 ? x.slice(2, -4) + '-' + x.slice(-4) : x.slice(2)}` : x; }
  if (el.name === 'cep') el.value = d.slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2');
});
/* confere tudo e leva até o primeiro campo com problema */
function patientData(d, form, parcial = false) {
  const falta = v => !(parcial && !String(v || '').trim()); // ao editar, campo vazio passa; preenchido é conferido
  const erro = (n, m) => { const i = form.elements[n]; i?.scrollIntoView({ block: 'center', behavior: 'smooth' }); i?.focus({ preventScroll: true }); toast(m, 'bad'); throw new Error(m); };
  if ('clinic_id' in d && !d.clinic_id) erro('clinic_id', 'Escolha quem vai atender.');
  if (d.name.trim().length < 5 || !d.name.trim().includes(' ')) erro('name', 'Informe o nome completo.');
  if (falta(d.cpf) && !cpfValid(d.cpf)) erro('cpf', 'CPF inválido. Confira os números.');
  if (falta(d.birth_date) && (!d.birth_date || d.birth_date > ymd(new Date()))) erro('birth_date', 'Informe a data de nascimento.');
  if (isMinor(d.birth_date)) { if (!d.guardian_name.trim().includes(' ')) erro('guardian_name', 'Paciente menor de 18 anos: informe o nome completo do responsável legal.'); if (!cpfValid(d.guardian_cpf)) erro('guardian_cpf', 'CPF do responsável inválido.'); if (onlyDigits(d.guardian_phone).length < 10) erro('guardian_phone', 'Informe o telefone do responsável com DDD.'); }
  if (falta(d.phone) && onlyDigits(d.phone).length < 10) erro('phone', 'Informe o celular com DDD.');
  const email = d.email.trim().toLowerCase(); if ((d.acesso || email) && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) erro('email', d.acesso ? 'Informe o e-mail: é com ele que o paciente entra.' : 'E-mail inválido.');
  const cep = onlyDigits(d.cep); if (cep && cep.length !== 8) erro('cep', 'O CEP tem 8 números.');
  if (falta(d.emergency_name) && d.emergency_name.trim().length < 2) erro('emergency_name', 'Informe um contato de emergência.');
  if (falta(d.emergency_phone) && onlyDigits(d.emergency_phone).length < 10) erro('emergency_phone', 'Informe o telefone do contato de emergência com DDD.');
  if (falta(d.session_city) && d.session_city.trim().length < 2) erro('session_city', 'Informe de qual cidade vai fazer as sessões.');
  const v = { name: d.name.trim(), cpf: onlyDigits(d.cpf), birth_date: d.birth_date, phone: onlyDigits(d.phone), email: email || null, cep: cep || null, ...extraOf(d) };
  PERFIL_PAC.forEach(k => v[k] = String(d[k] || '').trim());
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x || null]));
}
act('patNew', () => go('#/pacientes/novo'));
act('patEdit', el => go('#/paciente/' + el.dataset.id + '/editar'));
route('/pacientes/novo', async () => html`<div class="pagehead"><div class="row"><a class="iconbtn" href="#/pacientes" aria-label="Voltar">${icon('back')}</a><div><h1>Cadastrar paciente</h1><span class="small muted">Para atendimento online</span></div></div></div>${patientForm({}, { form: 'patNewSave' })}`, { need: 'staff', nav: '/pacientes/novo' });
onForm('patNewSave', async (d, form) => {
  const v = patientData(d, form), cid = S.clinic.id, off = !navigator.onLine || Sync.offline;
  if (!d.acesso || off) { /* sem acesso agora, ou sem internet: a ficha é gravada e o link vai depois, pela própria ficha */
    if ((await db.list('patients', { eq: { clinic_id: cid, cpf: v.cpf }, limit: 1 })).length) throw new Error('Já existe um paciente com esse CPF neste consultório.');
    const p = await db.insert('patients', { clinic_id: cid, ...v });
    toast(off ? 'Paciente salvo neste aparelho. Quando a internet voltar, toque em “Enviar link” na ficha.' : 'Paciente cadastrado.', 'ok'); go('#/paciente/' + p.id); return;
  }
  const r = await db.fn('conta', { action: 'criar_paciente', clinic_id: cid, ...v });
  history.replaceState(null, '', '#/paciente/' + r.patient_id); await router();
  inviteResult({ id: r.patient_id, name: v.name, phone: v.phone, email: v.email }, r);
});
route('/paciente/:id/editar', async ({ id }) => {
  const p = await db.one('patients', { eq: { id } }); if (!p) return html`<div class="card">Paciente não encontrado.</div>`;
  return html`<div class="pagehead"><div class="row"><a class="iconbtn" href="#/paciente/${id}" aria-label="Voltar">${icon('back')}</a><div><h1>Editar cadastro</h1><span class="small muted">${pname(p)}</span></div></div></div>${patientForm(p, { form: 'patSave', novo: false })}
    <div class="card" style="margin-top:14px"><h2>${p.active === false ? 'Cadastro arquivado' : 'Arquivar cadastro'}</h2><p class="small muted">${p.active === false ? 'Este paciente está fora da lista principal. O prontuário continua guardado.' : 'Tira o paciente da lista principal, sem apagar nada. O prontuário precisa ser guardado pelo prazo legal.'}</p><button class="btn" data-act="patArq" data-id="${id}" data-on="${p.active === false ? 1 : ''}">${p.active === false ? 'Voltar para a lista' : 'Arquivar'}</button></div>`;
}, { need: 'staff', nav: 'pacientes' });
onForm('patSave', async (d, form) => { const v = patientData(d, form, true); if (v.cpf && (await db.list('patients', { eq: { clinic_id: S.clinic.id, cpf: v.cpf }, neq: { id: d.id }, limit: 1 })).length) throw new Error('Já existe outro paciente com esse CPF neste consultório.'); await db.update('patients', { id: d.id }, v); toast('Cadastro salvo.', 'ok'); go('#/paciente/' + d.id); });
act('patArq', async el => { const on = !!el.dataset.on; if (!on && !await confirmBox('Arquivar este cadastro? Nada é apagado, e dá para voltar quando quiser.', 'Arquivar')) return; await db.update('patients', { id: el.dataset.id }, { active: on }); toast(on ? 'De volta à lista.' : 'Arquivado.', 'ok'); go(on ? '#/paciente/' + el.dataset.id : '#/pacientes'); });

/* ---------- administração: cadastra e entrega ao psicólogo; depois não lê a ficha ---------- */
route('/master/paciente-novo', async () => {
  const psis = (await db.list('clinics', { order: 'doctor_name' })).filter(c => c.approval === 'aprovado' && c.plan_status === 'ativo'), h = admHead('#/master/paciente-novo');
  if (!psis.length) return html`${h}<div class="card"><h2>Primeiro, cadastre quem vai atender</h2><p>Todo paciente pertence a um(a) psicólogo(a), e ainda não há nenhum ativo no sistema.</p><div class="row"><button class="btn primary" data-act="mNew">${icon('plus')} Cadastrar psicólogo(a)</button><a class="btn" href="#/master">Ver cadastros pendentes</a></div></div>`;
  return html`${h}<div class="termo" style="margin-bottom:14px"><b>Cadastrar paciente</b><p>A ficha vai direto para o(a) psicólogo(a) que você escolher. Por sigilo, depois de salvar ela só aparece para quem atende.</p></div>${patientForm({}, { form: 'mPatSave', psis })}`;
}, { need: 'master', nav: 'master' });
onForm('mPatSave', async (d, form) => {
  const v = patientData(d, form), nome = form.elements.clinic_id.selectedOptions[0].textContent;
  const r = await db.fn('conta', { action: 'criar_paciente', clinic_id: d.clinic_id, acesso: !!d.acesso, ...v }); router();
  setTimeout(() => modal('Paciente cadastrado', String(html`<p><b>${v.name}</b> já está na lista de <b>${nome}</b>.</p><p class="small muted">${r.email_sent ? 'O link de acesso foi enviado por e-mail ao paciente.' : 'O(a) psicólogo(a) recebeu um aviso e envia o link de acesso pela ficha do paciente.'}</p><button class="btn primary block" data-act="closeModal">Cadastrar outro</button>`)), 400);
});
