/* ===== PsiCuidar · páginas públicas: apresentação, entrar, criar consultório, página do(a) psicólogo(a) ===== */

/* ---------- apresentação (para psicólogos) ---------- */
const MARK_BIG = `<svg class="bigmark" viewBox="0 0 120 120"><path d="M30 42c0 21 11 31 30 31s30-10 30-31" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round"/><path d="M60 52v44" stroke="#fff" stroke-width="10" stroke-linecap="round"/><circle cx="60" cy="33" r="9.5" fill="#C9BCEB"/></svg>`;
route('/', async () => {
  if (S.user) { go(homeOf()); return ''; }
  applyBrand(null);
  return html`<div class="landing">
    <header class="lp-top"><a class="logo" href="#/"><img class="brandlogo" src="/logo.svg" alt="PsiCuidar"></a><span class="sp"></span><a class="btn ghost sm hide-xs" href="#/entrar?paciente=1">Sou paciente</a><a class="btn sm" href="#/entrar">Entrar</a></header>
    <section class="hero">
      <div class="hero-t">
        <h1>Seu consultório de psicologia online, com a porta sempre fechada.</h1>
        <p>Agenda, sessões por vídeo, prontuário e documentos num só lugar. Feito para psicólogas e psicólogos, com o sigilo no centro de tudo.</p>
        <div class="row"><a class="btn primary lg" href="#/criar-conta">Criar meu consultório</a><a class="btn lg" href="#/entrar?paciente=1">Sou paciente</a></div>
        <p class="tiny muted">O cadastro é liberado depois da conferência do CRP.</p>
      </div>
      <div class="hero-v" aria-hidden="true"><div class="scene">${raw(MARK_BIG)}
        <div class="bubble b1"><b>Quinta, 19h</b><span>Psicoterapia individual · toda semana</span></div>
        <div class="bubble b2">${face(4)}<span>“Hoje foi mais leve.”</span></div></div></div>
    </section>
    <section class="steps3">
      <div><h2>Antes da sessão</h2><p>A pessoa escolhe o horário na sua página, preenche o cadastro com contato de emergência e aceita o seu contrato terapêutico. Sessões semanais ou quinzenais entram na agenda de uma vez.</p></div>
      <div><h2>Durante</h2><p>A sala de vídeo abre no próprio navegador, com sala de espera e sem gravação. O vídeo vai criptografado de um aparelho ao outro, e você anota a evolução ao lado.</p></div>
      <div><h2>Depois</h2><p>A evolução fica no prontuário. Declaração, relatório, laudo e encaminhamento saem em PDF com a estrutura que o CFP pede.</p></div>
    </section>
    <section class="sigilo"><div><h2>Quem lê o prontuário</h2><p>Só você. Nem a administração do PsiCuidar consegue abrir suas anotações, documentos ou dados dos pacientes: a regra está no banco de dados.</p></div>
      <ul><li>${icon('lock')}<span><b>Prontuário e anotações restritas separados</b>, como orienta a Resolução CFP nº 1/2009.</span></li>
      <li>${icon('note')}<span><b>Diário de humor</b> que o paciente escreve entre as sessões e você acompanha em gráfico.</span></li>
      <li>${icon('shield')}<span><b>Contrato online</b> no formato da Resolução CFP nº 9/2024, com data e versão do aceite.</span></li></ul></section>
    <footer class="foot">PsiCuidar · <a href="/privacidade" target="_blank">Privacidade</a> · <a href="/termos" target="_blank">Termos</a><br>Criação e desenvolvimento: Mh.cuidarsaude@gmail.com · Ideia: FÁBIO RIBEIRO ARAÚJO / PSICÓLOGO<br>Em crise ou risco? Ligue 188 (CVV, 24 h, grátis) ou 192 (SAMU).</footer>
  </div>`;
}, { shell: false });

/* ---------- entrar ---------- */
route('/entrar', async (_, q) => {
  if (q.get('aba') === '1') { try { if (!TAB.on()) { sessionStorage.setItem('psi_tab', '1'); S.ready = false; S.user = null; await loadSession(true); } } catch { } }
  if (S.user) { go(q.get('volta') || homeOf()); return ''; }
  if (q.get('paciente')) after(() => { const f = document.querySelector('[data-form=findClinic] input'); f?.scrollIntoView({ block: 'center' }); f?.focus(); });
  const aviso = q.get('cadastro') === 'pendente' ? 'Cadastro recebido! ' + approvalMessage('pendente') : q.get('aviso') ? approvalMessage(q.get('aviso')) : '';
  return html`<div class="authbox card">
    <div class="center">${raw('<img src="/logo.svg" alt="PsiCuidar" class="authlogo">')}</div>
    <h1>Entrar</h1>${aviso ? html`<div class="termo warnbox" role="alert">${aviso}</div>` : ''}${TAB.on() ? html`<p class="tiny muted">Login só nesta aba: as outras abas continuam com a conta delas.</p>` : ''}
    <form data-form="login" class="stack">
      <input type="hidden" name="volta" value="${q.get('volta') || ''}">
      <label class="fl">E-mail<input class="in" name="email" type="email" required autocomplete="email"></label>
      <label class="fl">Senha<input class="in" name="password" type="password" required autocomplete="current-password"></label>
      <div class="formerr hidden"></div>
      <button class="btn primary block">Entrar</button>
    </form>
    <p class="small muted">Esqueceu a senha? Paciente: fale com o consultório, que redefine na hora. Psicólogo(a): fale com o suporte do PsiCuidar.</p>
    <hr>
    <h2>Sou paciente novo</h2>
    <p class="small muted">O cadastro é feito pela página do seu(sua) psicólogo(a). Cole aqui o link que ele enviou (ou só o final dele):</p>
    <form data-form="findClinic" class="row"><input class="in grow" name="slug" required placeholder="ex.: …/#/m/dra-ana ou dra-ana"><button class="btn primary">Continuar</button></form>
    <hr>
    <p class="small">É psicóloga ou psicólogo e ainda não tem conta? <a href="#/criar-conta">Crie seu consultório</a>.</p>
  </div>`;
});
onForm('login', async d => { await Auth.login(d.email, d.password); toast('Bem-vindo(a)!', 'ok'); go(d.volta || homeOf()); });

/* ---------- criar consultório (psicólogo(a)) ---------- */
route('/criar-conta', async () => {
  if (S.user) { go(homeOf()); return ''; }
  return html`<div class="authbox card wide">
    <div class="center">${raw('<img src="/logo.svg" alt="PsiCuidar" class="authlogo">')}</div>
    <h1>Crie seu consultório online</h1><p class="muted small">O administrador confere e registra o seu CRP antes de liberar o acesso. Se já quiser informar o número, ajuda a agilizar.</p>
    <form data-form="signupDoctor" class="grid g2 collapse">
      <label class="fl">Seu nome completo<input class="in" name="doctor_name" required autocomplete="name"></label>
      <label class="fl">CRP (opcional)<input class="in" name="council" placeholder="03/12345" pattern="(CRP\\s*)?[0-9]{2}\\s*/\\s*[0-9]{3,6}" title="Região e número, por exemplo 03/12345"></label>
      <label class="fl">Abordagem<input class="in" name="specialty" list="abord" placeholder="Ex.: TCC, psicanálise"><datalist id="abord">${['Terapia Cognitivo-Comportamental', 'Psicanálise', 'Abordagem Centrada na Pessoa', 'Gestalt-terapia', 'Análise do Comportamento', 'Terapia Sistêmica', 'Psicologia Analítica', 'Terapia de Aceitação e Compromisso', 'Neuropsicologia'].map(x => html`<option value="${x}">`)}</datalist></label>
      <label class="fl">Nome do consultório (opcional)<input class="in" name="clinic_name"></label>
      <label class="fl">WhatsApp<input class="in" name="whatsapp" inputmode="tel" required placeholder="(75) 99999-9999"></label>
      <label class="fl">E-mail de acesso<input class="in" name="email" type="email" required autocomplete="email"></label>
      <label class="fl">Senha (mín. 8 caracteres)<input class="in" name="password" type="password" minlength="8" required autocomplete="new-password"></label>
      <label class="fl">Repita a senha<input class="in" name="password2" type="password" minlength="8" required autocomplete="new-password"></label>
      <label class="chk span2"><input type="checkbox" name="ok" required> Li e aceito os <a href="/termos" target="_blank">termos de uso</a> e a <a href="/privacidade" target="_blank">política de privacidade</a> (LGPD) do PsiCuidar.</label>
      <div class="formerr hidden span2"></div>
      <button class="btn primary block span2">Enviar cadastro</button>
    </form>
    <p class="small center">Já tem conta? <a href="#/entrar">Entrar</a></p>
  </div>`;
});
onForm('signupDoctor', async d => {
  if (d.password !== d.password2) throw new Error('As senhas não conferem.');
  if (onlyDigits(d.whatsapp).length < 10) throw new Error('Informe o WhatsApp com DDD.');
  await db.fn('conta', { action: 'signup_medico', ...d });
  clearSession();
  
  go('#/entrar?cadastro=pendente');
});

/* ---------- página pública do(a) psicólogo(a) + agendamento ---------- */
const PUB = {};
async function pubClinic(slug) {
  if (PUB[slug] && Date.now() - PUB[slug].at < 60000) return PUB[slug].c;
  const c = await db.rpc('public_clinic', { p_slug: slug });
  if (c) PUB[slug] = { c, at: Date.now() };
  return c;
}
function pubFrame(c, body) {
  return html`<div class="pub">
    <header class="pub-top"><a class="logo" href="#/m/${c.slug}">${c.logo_path ? html`<img class="clogo" src="${db.publicUrl(c.logo_path)}" alt="">` : html`<span class="cmark">${initials(c.doctor_name)}</span>`}<span class="cname">${c.name}</span></a><span class="sp"></span>
      ${S.user ? html`<a class="btn ghost sm" href="#/minha-area">Minha área</a><button class="btn ghost sm" data-act="logout">Sair</button>` : html`<a class="btn ghost sm" href="#/m/${c.slug}/entrar">Entrar</a><a class="btn primary sm" href="#/m/${c.slug}/cadastro">Cadastrar</a>`}</header>
    <main class="pub-main">${body}</main>
    <footer class="foot">${c.name}${c.council ? ' · ' + c.council : ''} · atendimento online pelo <a href="#/">${LOGO_MARK()} PsiCuidar</a><br>Criação e desenvolvimento: Mh.cuidarsaude@gmail.com · Ideia: FÁBIO RIBEIRO ARAÚJO / PSICÓLOGO</footer>
  </div>`;
}
function slotDays(from) { return [...Array(7)].map((_, i) => addDays(from, i)); }

route('/m/:slug', async ({ slug }, q) => {
  const c = await pubClinic(slug);
  if (!c) return html`<div class="pub"><main class="pub-main"><div class="card center"><h1>Página não encontrada</h1><p class="muted">Confira o endereço com o consultório.</p><a class="btn" href="#/">Conhecer o PsiCuidar</a></div></main></div>`;
  applyBrand(c);
  const types = c.types || [];
  const tId = q.get('t'), type = types.find(t => t.id === tId);
  const header = html`<section class="doc card">
      ${c.photo_path ? html`<img class="docphoto" src="${db.publicUrl(c.photo_path)}" alt="">` : html`<span class="docphoto ph">${initials(c.doctor_name)}</span>`}
      <div class="grow"><h1>${c.doctor_name}</h1><div class="muted">${[c.specialty, c.council].filter(Boolean).join(' · ')}</div>
        ${c.bio ? html`<p class="bio">${c.bio}</p>` : ''}
        <div class="row small">${c.whatsapp ? html`<a href="${waLink(c.whatsapp, 'Olá! Vim pela página de agendamento online.')}" target="_blank" rel="noopener">${icon('wa')} WhatsApp</a>` : ''}${c.instagram ? html`<a href="https://instagram.com/${c.instagram.replace(/^@/, '')}" target="_blank" rel="noopener">@${c.instagram.replace(/^@/, '')}</a>` : ''}<span class="pill accent">${icon('video')} Atendimento online</span></div></div></section>`;
  if (!c.open) return pubFrame(c, html`${header}<div class="card center"><h2>Agenda online temporariamente indisponível</h2><p class="muted">Fale com o consultório${c.whatsapp ? ' pelo WhatsApp' : ''} para marcar sua sessão.</p></div>`);
  const access = S.user ? '' : html`<div class="card access"><div class="acc-col"><b>Já é paciente?</b><span class="small muted">Veja suas sessões, pagamentos e documentos.</span><a class="btn" href="#/m/${c.slug}/entrar">${icon('user')} Entrar</a></div><div class="acc-col"><b>Primeira vez aqui?</b><span class="small muted">Faça seu cadastro e já agende.</span><a class="btn primary" href="#/m/${c.slug}/cadastro">${icon('plus')} Cadastrar novo paciente</a></div></div>`;
  if (!type) return pubFrame(c, html`${header}${access}<h2 class="sect">Escolha o tipo de sessão</h2>
    <div class="grid g2 collapse">${types.map(t => html`<a class="card tcard" href="#/m/${c.slug}?t=${t.id}"><div class="row between"><h3>${t.name}</h3><b class="price">${Number(t.price) ? BRL(t.price) : 'Sem custo'}</b></div>${t.description ? html`<p class="small muted">${t.description}</p>` : ''}<div class="row small muted">${icon('clock')} ${t.duration_min} min · ${icon('video')} por vídeo</div><span class="btn primary sm">Ver horários ${icon('chev')}</span></a>`)}</div>
    ${!types.length ? html`<div class="card muted">Nenhum tipo de sessão disponível no momento.</div>` : ''}`);

  // horários
  const today = startOfDay(new Date());
  const from = q.get('d') ? parseYmd(q.get('d')) : today;
  const start = from < today ? today : from;
  const slots = await db.rpc('public_slots', { p_slug: c.slug, p_type: type.id, p_from: ymd(start), p_days: 7 });
  const by = {}; slots.forEach(s => (by[ymd(s.starts_at)] = by[ymd(s.starts_at)] || []).push(s.starts_at));
  const sel = q.get('s');
  const qs = (o) => '#/m/' + c.slug + '?' + new URLSearchParams({ t: type.id, d: ymd(start), ...o }).toString();
  let step = '';
  if (sel) step = await bookingStep(c, type, sel);
  return pubFrame(c, html`${header}
    <div class="card"><div class="row between"><div><a class="small" href="#/m/${c.slug}">${icon('back')} trocar tipo</a><h2>${type.name}</h2><div class="small muted">${type.duration_min} min · ${Number(type.price) ? BRL(type.price) : 'sem custo'} · por vídeo</div></div></div>
      ${sel ? html`<div class="chosen">${icon('cal')} <b>${fLong(sel)} às ${fTime(sel)}</b> <a class="small" href="${qs({})}">trocar horário</a></div>` : html`
      <div class="weeknav"><a class="btn sm ${start <= today ? 'disabled' : ''}" href="${qs({ d: ymd(addDays(start, -7) < today ? today : addDays(start, -7)) })}">${icon('chevl')}</a><span class="small"><b>${fDate(start)}</b> a <b>${fDate(addDays(start, 6))}</b></span><a class="btn sm" href="${qs({ d: ymd(addDays(start, 7)) })}">${icon('chev')}</a></div>
      <div class="days">${slotDays(start).map(d => html`<div class="day"><div class="dh">${WDS[d.getDay()]}<b>${pad(d.getDate())}/${pad(d.getMonth() + 1)}</b></div>${(by[ymd(d)] || []).map(s => html`<a class="slot" href="${qs({ s })}">${fTime(s)}</a>`)}${!(by[ymd(d)] || []).length ? html`<span class="noslot">—</span>` : ''}</div>`)}</div>
      ${!slots.length ? html`<p class="muted small center">Sem horários livres nesta semana. Veja a próxima semana.</p>` : ''}`}
    </div>${step}`);
}, { shell: false });

async function bookingStep(c, type, sel) {
  if (!S.user) return html`<div class="card"><h2>Falta pouco: identifique-se</h2><p class="small muted">Primeira vez? Crie sua conta grátis. Já tem conta (inclusive de outro consultório do PsiCuidar)? Basta entrar.</p>
    <div class="grid g2 collapse">
      <form data-form="pubSignup" class="stack"><h3>Criar conta</h3><input type="hidden" name="back" value="${location.hash}">
        <label class="fl">Nome completo<input class="in" name="name" required></label>
        <label class="fl">E-mail<input class="in" name="email" type="email" required></label>
        <label class="fl">Senha (mín. 8)<input class="in" name="password" type="password" minlength="8" required></label>
        <div class="formerr hidden"></div><button class="btn primary block">Criar conta e continuar</button></form>
      <form data-form="pubLogin" class="stack"><h3>Já tenho conta</h3><input type="hidden" name="back" value="${location.hash}">
        <label class="fl">E-mail<input class="in" name="email" type="email" required></label>
        <label class="fl">Senha<input class="in" name="password" type="password" required></label>
        <div class="formerr hidden"></div><button class="btn block">Entrar e continuar</button></form>
    </div></div>`;
  if (S.member) return html`<div class="card warnbox">Você está logado como equipe de um consultório. Para agendar como paciente, saia e entre com uma conta de paciente.</div>`;
  const p = S.patients.find(x => x.clinic_id === c.id);
  const done = p && p.cpf && p.birth_date && p.phone && p.emergency_phone;
  const fee = Number(type.price), rules = payRules(c, fee);
  return html`<div class="card"><h2>${done ? 'Confirme seu agendamento' : 'Complete seu cadastro'}</h2>
    <form data-form="pubBook" class="stack">
      <input type="hidden" name="slug" value="${c.slug}"><input type="hidden" name="type" value="${type.id}"><input type="hidden" name="start" value="${sel}">
      <div class="grid g2 collapse">
        <label class="fl">Nome completo<input class="in" name="name" required value="${p?.name || S.user.user_metadata?.name || ''}"></label>
        <label class="fl">CPF<input class="in" name="cpf" required inputmode="numeric" value="${fCPF(p?.cpf || '')}"></label>
        <label class="fl">Data de nascimento<input class="in" name="birth" type="date" required value="${p?.birth_date || ''}"></label>
        <label class="fl">Celular com WhatsApp<input class="in" name="phone" required inputmode="tel" value="${fPhone(p?.phone || '')}"></label>
        ${extraFields(p || {})}
      </div>
      <label class="fl">O que te traz aqui? (opcional)<textarea class="in" name="reason" rows="2" placeholder="Escreva só o que se sentir à vontade para contar. Só seu(sua) psicólogo(a) lê."></textarea></label>
      <div class="termo"><b>Contrato do atendimento online</b><div class="contract-view">${contractOf(c)}</div></div>
      <label class="chk"><input type="checkbox" name="consent" required> Li e aceito o contrato${isMinor(p?.birth_date) ? ', como responsável legal' : ''}.</label>
      ${rules.length ? html`<div class="termo pay"><b>Condições de pagamento · ${BRL(fee)}</b><ul>${rules.map(r => html`<li>${r}</li>`)}</ul>${c.pix_key ? html`<p>PIX: <b>${c.pix_key}</b>${c.pix_holder ? ' · ' + c.pix_holder : ''}</p>` : ''}${c.pay_instructions ? html`<p>${c.pay_instructions}</p>` : ''}</div>
        <label class="chk"><input type="checkbox" name="terms" required> Aceito as condições de pagamento.</label>` : ''}
      <div class="formerr hidden"></div>
      <button class="btn primary lg block">Confirmar agendamento</button>
    </form></div>`;
}
onForm('pubSignup', async d => { await db.fn('conta', { action: 'signup_paciente', name: d.name, email: d.email, password: d.password }); await Auth.login(d.email, d.password); toast('Conta criada!', 'ok'); go(d.back); router(); });
onForm('pubLogin', async d => { await Auth.login(d.email, d.password); go(d.back); router(); });
onForm('pubBook', async d => {
  if (!cpfValid(d.cpf)) throw new Error('CPF inválido. Confira os números.');
  await db.rpc('save_my_patient', { p_slug: d.slug, p_name: d.name, p_cpf: d.cpf, p_birth: d.birth, p_phone: d.phone, p_extra: extraOf(d) });
  const r = await db.rpc('book_online', { p_slug: d.slug, p_type: d.type, p_start: d.start, p_reason: d.reason || null, p_consent: !!d.consent, p_terms: !!d.terms });
  await loadSession(true);
  toast('Sessão agendada!', 'ok');
  go('#/minha-area?nova=' + r.appointment_id);
});

onForm('findClinic', async d => {
  const slug = String(d.slug).trim().toLowerCase().replace(/.*#\/m\//, '').replace(/[/?#].*$/, '').replace(/[^a-z0-9-]/g, '');
  const c = slug && await pubClinic(slug);
  if (!c) throw new Error('Não encontramos esse consultório. Confira o link com o seu(sua) psicólogo(a).');
  go('#/m/' + c.slug + '/cadastro');
});

route('/m/:slug/cadastro', async ({ slug }, q) => {
  const c = await pubClinic(slug); if (!c) { go('#/entrar'); return ''; }
  applyBrand(c);
  if (S.user && S.patients.some(p => p.clinic_id === c.id)) { go(q.get('volta') || '#/minha-area'); return ''; }
  const logged = !!S.user && !S.member;
  return pubFrame(c, html`<div class="authbox card wide"><h1>Cadastro de novo paciente</h1><p class="small muted">${c.name}${c.council ? ' · ' + c.council : ''}.</p>
    ${S.member ? html`<div class="warnbox card small">Você está logado como equipe de um consultório. Saia para cadastrar um paciente por aqui, ou use “Pacientes → Novo paciente” no seu painel.</div>` : html`
    <form data-form="patSignup" class="grid g2 collapse"><input type="hidden" name="slug" value="${c.slug}"><input type="hidden" name="volta" value="${q.get('volta') || ''}">
      <label class="fl span2">Nome completo<input class="in" name="name" required autocomplete="name" value="${logged ? (S.user.user_metadata?.name || '') : ''}"></label>
      <label class="fl">CPF<input class="in" name="cpf" required inputmode="numeric" placeholder="000.000.000-00"></label>
      <label class="fl">Data de nascimento<input class="in" name="birth" type="date" required></label>
      <label class="fl">Celular com WhatsApp<input class="in" name="phone" required inputmode="tel" placeholder="(75) 99999-9999"></label>
      ${extraFields()}
      ${logged ? html`<label class="fl">E-mail de acesso<input class="in" value="${S.user.email}" readonly></label>` : html`
      <label class="fl">E-mail<input class="in" name="email" type="email" required autocomplete="email"></label>
      <label class="fl">Senha (mín. 8 caracteres)<input class="in" name="password" type="password" minlength="8" required autocomplete="new-password"></label>
      <label class="fl">Repita a senha<input class="in" name="password2" type="password" minlength="8" required autocomplete="new-password"></label>`}
      <label class="chk span2"><input type="checkbox" name="lgpd" required> Autorizo o uso dos meus dados pelo consultório para o meu atendimento, conforme a LGPD (Lei 13.709/2018).</label>
      <div class="formerr hidden span2"></div>
      <button class="btn primary lg span2">Criar meu cadastro</button>
    </form>`}
    <p class="small center">Já tem cadastro? <a href="#/m/${c.slug}/entrar">Entrar</a></p></div>`);
}, { shell: false });
onForm('patSignup', async d => {
  if (!cpfValid(d.cpf)) throw new Error('CPF inválido. Confira os números.');
  if (onlyDigits(d.phone).length < 10) throw new Error('Informe o celular com DDD.');
  if (!S.user) {
    if (d.password !== d.password2) throw new Error('As senhas não conferem.');
    await db.fn('conta', { action: 'signup_paciente', name: d.name, email: d.email, password: d.password });
    await Auth.login(d.email, d.password);
  }
  await db.rpc('save_my_patient', { p_slug: d.slug, p_name: d.name, p_cpf: d.cpf, p_birth: d.birth, p_phone: d.phone, p_extra: extraOf(d) });
  await loadSession(true);
  toast('Cadastro feito! Agora é só escolher o horário.', 'ok');
  go(d.volta || '#/m/' + d.slug);
});

route('/ativar/:token', async ({ token }) => {
  let v;
  try { v = await db.fn('conta', { action: 'ver_convite', token }); }
  catch (e) { return html`<div class="pub"><main class="pub-main"><div class="authbox card center"><h1>Link inválido</h1><p class="muted">${e.message}</p><a class="btn" href="#/entrar">Ir para entrar</a></div></main></div>`; }
  const c = v.clinic; applyBrand(c);
  const box = body => pubFrame({ ...c, open: true }, html`<div class="authbox card">${body}</div>`);
  if (v.validated) return box(html`<h1>Cadastro já validado ✅</h1><p>Seu acesso ao ${c.name} já está ativo. Entre com seu e-mail e senha.</p><a class="btn primary block" href="#/m/${c.slug}/entrar">Entrar</a>`);
  if (v.used) return box(html`<h1>Link substituído</h1><p class="muted">O consultório enviou um link mais novo. Use a última mensagem que você recebeu por e-mail ou WhatsApp.</p>`);
  if (v.expired) return box(html`<h1>Link vencido</h1><p class="muted">Este link valia por 7 dias. Peça ao consultório para reenviar.</p>`);
  if (S.user) { AUTH.del(); S.user = null; S.patients = []; }
  return box(html`<h1>Valide seu cadastro</h1>
    <p>Olá, <b>${v.name}</b>! O ${c.name}${c.doctor_name ? ' (' + c.doctor_name + ')' : ''} fez o seu cadastro para atendimento online.</p>
    <p class="small muted">Seu e-mail de acesso: <b>${v.email}</b>. Agora é só criar a sua senha.</p>
    <form data-form="ativar" class="stack"><input type="hidden" name="token" value="${token}"><input type="hidden" name="slug" value="${c.slug}">
      <label class="fl">Crie uma senha (mín. 8 caracteres)<input class="in" name="password" type="password" minlength="8" required autocomplete="new-password"></label>
      <label class="fl">Repita a senha<input class="in" name="password2" type="password" minlength="8" required autocomplete="new-password"></label>
      <label class="chk"><input type="checkbox" name="lgpd" required> Confirmo meus dados e autorizo o uso deles pelo consultório para o meu atendimento, conforme a LGPD (Lei 13.709/2018).</label>
      <div class="formerr hidden"></div><button class="btn primary lg block">Validar e entrar</button></form>`);
}, { shell: false });
onForm('ativar', async d => {
  if (d.password !== d.password2) throw new Error('As senhas não conferem.');
  const r = await db.fn('conta', { action: 'ativar', token: d.token, password: d.password, lgpd: !!d.lgpd });
  await Auth.login(r.email, d.password);
  toast('Cadastro validado! Bem-vindo(a).', 'ok');
  go('#/minha-area');
});

route('/m/:slug/entrar', async ({ slug }) => {
  const c = await pubClinic(slug); if (!c) { go('#/entrar'); return ''; }
  applyBrand(c);
  if (S.user) { go('#/minha-area'); return ''; }
  return pubFrame(c, html`<div class="authbox card"><h1>Área do paciente</h1><p class="small muted">${c.name}</p>
    <form data-form="login" class="stack"><input type="hidden" name="volta" value="#/minha-area">
      <label class="fl">E-mail<input class="in" name="email" type="email" required></label>
      <label class="fl">Senha<input class="in" name="password" type="password" required></label>
      <div class="formerr hidden"></div><button class="btn primary block">Entrar</button></form>
    <p class="small muted">Esqueceu a senha? Fale com o consultório${c.whatsapp ? html` pelo <a href="${waLink(c.whatsapp, 'Olá! Esqueci a senha da área do paciente.')}" target="_blank" rel="noopener">WhatsApp</a>` : ''}.</p>
    <a class="btn block" href="#/m/${c.slug}/cadastro">${icon('plus')} Sou paciente novo: quero me cadastrar</a></div>`);
}, { shell: false });
