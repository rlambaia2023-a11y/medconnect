/* ===== PsiCuidar · entrar: senha, biometria, esqueci a senha e confirmação de e-mail ===== */
const LOGIN = { email: '', aviso: '', espera: 0, slug: '' }; // só na memória: nada disso vai para o endereço
const pwField = (label, name = 'password', auto = 'current-password', min = 0) => html`<label class="fl">${label}<span class="pwbox"><input class="in" name="${name}" type="password" required autocomplete="${auto}" ${min ? raw(`minlength="${min}"`) : ''}><button type="button" class="pweye" data-act="pwEye" aria-label="Mostrar senha">${icon('eye')}</button></span></label>`;
act('pwEye', el => { const i = el.parentElement.querySelector('input'), on = i.type === 'password'; i.type = on ? 'text' : 'password'; el.setAttribute('aria-label', on ? 'Esconder senha' : 'Mostrar senha'); el.classList.toggle('on', on); });

/* ---------- biometria (passkey) ---------- */
const Bio = {
  ok: () => !!window.PublicKeyCredential && !!navigator.credentials?.get,
  async device() { try { return Bio.ok() && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; } },
  enc: b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)),
  err(e) { if (e?.name === 'NotAllowedError') return new Error('Biometria cancelada.'); if (e?.name === 'InvalidStateError') return new Error('Este aparelho já está ativado.'); return e; },
  async entrar() {
    const { flow, options: o } = await db.fn('passkey', { action: 'login_options' });
    let c; try { c = await navigator.credentials.get({ publicKey: { ...o, challenge: Bio.dec(o.challenge), allowCredentials: [] } }); } catch (e) { throw Bio.err(e); }
    const r = c.response, x = await db.fn('passkey', { action: 'login_verify', flow, response: { id: c.id, rawId: Bio.enc(c.rawId), type: c.type, clientExtensionResults: {}, response: { authenticatorData: Bio.enc(r.authenticatorData), clientDataJSON: Bio.enc(r.clientDataJSON), signature: Bio.enc(r.signature), userHandle: r.userHandle ? Bio.enc(r.userHandle) : undefined } } });
    await Auth.finish(await db.req('/auth/v1/verify', { method: 'POST', body: { type: 'magiclink', token_hash: x.token_hash } }, false), 'biometria');
  },
  async ativar() {
    const { flow, options: o } = await db.fn('passkey', { action: 'reg_options' });
    let c; try { c = await navigator.credentials.create({ publicKey: { ...o, challenge: Bio.dec(o.challenge), user: { ...o.user, id: Bio.dec(o.user.id) }, excludeCredentials: (o.excludeCredentials || []).map(k => ({ ...k, id: Bio.dec(k.id) })) } }); } catch (e) { throw Bio.err(e); }
    const r = c.response;
    await db.fn('passkey', { action: 'reg_verify', flow, response: { id: c.id, rawId: Bio.enc(c.rawId), type: c.type, clientExtensionResults: {}, response: { attestationObject: Bio.enc(r.attestationObject), clientDataJSON: Bio.enc(r.clientDataJSON), transports: r.getTransports?.() || [] } } });
    LS.set('psi_bio', 1);
  },
};
async function depoisDeEntrar(volta) {
  toast('Bem-vindo(a)!', 'ok'); go(volta || homeOf());
  if (!LS.get('psi_bio') && !LS.get('psi_bio_nao') && !TAB.on() && await Bio.device()) setTimeout(() => { if (S.user) modal('Ativar Face ID ou biometria?', String(html`<p>Na próxima vez, entre com o rosto ou a digital, sem digitar a senha. Ative só se este aparelho for seu: quem desbloqueia o aparelho consegue entrar na conta.</p><div class="row"><button class="btn primary" data-act="bioOn">${icon('lock')} Ativar agora</button><button class="btn" data-act="bioNo">Agora não</button></div>`)); }, 900);
}
act('bioOn', async () => { await Bio.ativar(); closeModal(); toast('Biometria ativada neste aparelho.', 'ok'); if (document.getElementById('segBio')) segFill(); });
act('bioNo', () => { LS.set('psi_bio_nao', 1); closeModal(); });
act('bioIn', async el => { await Bio.entrar(); await depoisDeEntrar(el.dataset.volta); });
/* senha e aparelhos da própria pessoa: usado pelo psicólogo, paciente e administração */
const segCard = () => { after(segFill); return html`<div class="card" id="segCard"><h2>${icon('lock')} Minha senha e biometria</h2><div class="row"><button class="btn" data-act="pwMine">Trocar minha senha</button><button class="btn" data-act="bioOn" id="segBioOn" hidden>Ativar Face ID ou biometria</button></div><div id="segBio"></div></div>`; };
async function segFill() {
  const b = document.getElementById('segBio'); if (!b) return;
  Bio.device().then(ok => { const e = document.getElementById('segBioOn'); if (e) e.hidden = !ok; });
  const { list } = await db.fn('passkey', { action: 'list' }).catch(() => ({ list: [] }));
  b.innerHTML = list.length ? String(html`<p class="small muted">Aparelhos que entram com biometria:</p><div class="list">${list.map(k => html`<div class="li"><span class="grow"><span class="t">${k.device || 'Aparelho'}</span><span class="tiny muted">ativado em ${fDate(k.created_at)}${k.last_used_at ? ' · usado em ' + fDT(k.last_used_at) : ''}</span></span><button class="btn sm" data-act="bioRm" data-id="${k.id}">Remover</button></div>`)}</div>`) : '';
}
act('bioRm', async el => { if (!await confirmBox('Remover a biometria deste aparelho? A senha continua valendo.', 'Remover', true)) return; await db.fn('passkey', { action: 'remove', id: el.dataset.id }); LS.del('psi_bio'); segFill(); toast('Removida.', 'ok'); });

/* ---------- instalar no celular ---------- */
let INSTALL = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); INSTALL = e; const b = document.getElementById('btInstall'); if (b) b.hidden = false; });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = () => /iPhone|iPad/.test(navigator.userAgent);
act('install', async () => { if (INSTALL) { INSTALL.prompt(); INSTALL = null; return; } modal('Instalar no iPhone', String(html`<p>No Safari, toque em <b>Compartilhar</b> e depois em <b>Adicionar à Tela de Início</b>.</p>`)); });

/* ---------- caixa de entrar, igual para psicólogo, paciente e administração ---------- */
function loginBox({ volta = '', slug = '' } = {}) {
  LOGIN.slug = slug;
  const aviso = LOGIN.aviso; LOGIN.aviso = '';
  after(async () => { const b = document.getElementById('bioBox'); if (b && await Bio.device()) b.hidden = false; });
  return html`${aviso ? html`<div class="termo warnbox" role="alert">${aviso}</div>` : ''}
    <form data-form="login" class="stack">
      <input type="hidden" name="volta" value="${volta}">
      <label class="fl">E-mail<input class="in" name="email" type="email" required autocomplete="username webauthn" value="${LOGIN.email}"></label>
      ${pwField('Senha')}
      <div class="formerr hidden"></div>
      <button class="btn primary block">Entrar</button>
    </form>
    <div id="bioBox" hidden><button class="btn block" data-act="bioIn" data-volta="${volta}">${icon('lock')} Entrar com Face ID ou biometria</button></div>
    <p class="center"><a href="#/esqueci-senha">Esqueci minha senha</a></p>
    ${standalone() ? '' : html`<p class="center"><button class="btn sm" id="btInstall" data-act="install" ${INSTALL || isIOS() ? '' : 'hidden'}>${icon('down')} Instalar o aplicativo</button></p>`}`;
}
const loginTabs = on => html`<nav class="seg tabs authtabs" aria-label="Entrar ou cadastrar"><a class="${on === 'entrar' ? 'on' : ''}" href="#/entrar">Entrar</a><a class="${on === 'cadastro' ? 'on' : ''}" href="#/criar-conta">Cadastro</a></nav>`;
/* cadastro concluído: volta na hora para a tela de entrar, com o e-mail preenchido e o aviso */
function voltarAoLogin({ email, aviso, para = '#/entrar', r = {} }) {
  clearSession(); LOGIN.email = String(email || '').trim().toLowerCase(); LOGIN.aviso = aviso;
  if (r.confirmar) { LOGIN.depois = { aviso, para }; LOGIN.espera = r.enviado ? Date.now() + 60000 : 0; go('#/confirmar-email'); return; }
  go(para);
}
onForm('login', async d => {
  LOGIN.email = d.email.trim().toLowerCase();
  try { await Auth.login(d.email, d.password); }
  catch (e) { if (e.raw && /not confirmed/i.test(e.raw)) { LOGIN.depois = { aviso: 'E-mail confirmado. Agora é só entrar.', para: LOGIN.slug ? '#/m/' + LOGIN.slug + '/entrar' : '#/entrar' }; go('#/confirmar-email'); return; } throw e; }
  await depoisDeEntrar(d.volta);
});
const contar = id => { const f = () => { const b = document.getElementById(id); if (!b) return; const s = Math.ceil((LOGIN.espera - Date.now()) / 1000); b.disabled = s > 0; b.textContent = s > 0 ? `Pedir outro código em ${s}s` : b.dataset.t; if (s > 0) setTimeout(f, 1000); }; f(); };
const codeField = () => html`<label class="fl">Código de 6 números<input class="in code6" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required placeholder="000000"></label>`;
const voltaLogin = () => LOGIN.slug ? '#/m/' + LOGIN.slug + '/entrar' : '#/entrar';

route('/confirmar-email', async () => {
  after(() => contar('btCode'));
  return html`<div class="authbox card"><div class="center">${sysLogo('authlogo')}</div><h1>Confirme seu e-mail</h1><p class="small muted">Enviamos um código de 6 números. Veja também a caixa de spam.</p>
    <form data-form="confEmail" class="stack"><label class="fl">E-mail<input class="in" name="email" type="email" required value="${LOGIN.email}"></label>${codeField()}<div class="formerr hidden"></div><button class="btn primary block">Confirmar</button></form>
    <button class="btn block" id="btCode" data-t="Enviar outro código" data-act="confNovo">Enviar outro código</button><p class="center small"><a href="${voltaLogin()}">Voltar para entrar</a></p></div>`;
});
act('confNovo', async () => { const e = document.querySelector('[data-form=confEmail] [name=email]').value.trim().toLowerCase(); if (!e) throw new Error('Informe o e-mail.'); await db.fn('conta', { action: 'reenviar_codigo', email: e }); LOGIN.espera = Date.now() + 60000; contar('btCode'); toast('Se o cadastro existir, o código chega em instantes.', 'ok'); });
onForm('confEmail', async d => { await db.fn('conta', { action: 'confirmar_email', email: d.email, code: d.code }); LOGIN.email = d.email.trim().toLowerCase(); LOGIN.aviso = LOGIN.depois?.aviso || 'E-mail confirmado. Agora é só entrar.'; go(LOGIN.depois?.para || '#/entrar'); });

route('/esqueci-senha', async () => {
  const { email } = await db.fn('conta', { action: 'recursos' }).catch(() => ({ email: false }));
  if (!email) return html`<div class="authbox card"><div class="center">${sysLogo('authlogo')}</div><h1>Esqueci minha senha</h1><p><b>Paciente:</b> fale com o seu consultório. O(a) psicólogo(a) cria uma senha nova na hora.</p><p><b>Psicólogo(a):</b> fale com a administração${SYS.contact_email ? html`: <a href="mailto:${SYS.contact_email}">${SYS.contact_email}</a>` : ''}.</p><a class="btn block" href="${voltaLogin()}">Voltar para entrar</a></div>`;
  after(() => contar('btCode'));
  return html`<div class="authbox card"><div class="center">${sysLogo('authlogo')}</div><h1>Redefinir a senha</h1><p class="small muted">Informe o e-mail da conta. Se ela existir, você recebe um código de 6 números para criar uma senha nova.</p>
    <form data-form="novaSenha" class="stack"><label class="fl">E-mail<input class="in" name="email" type="email" required autocomplete="username" value="${LOGIN.email}"></label>
      <button type="button" class="btn block" id="btCode" data-t="Enviar código por e-mail" data-act="senhaCod">Enviar código por e-mail</button>
      ${codeField()}${pwField('Senha nova (mín. 8; administração, 12)', 'password', 'new-password', 8)}${pwField('Repita a senha nova', 'password2', 'new-password', 8)}
      <div class="formerr hidden"></div><button class="btn primary block">Salvar senha nova</button></form><p class="center small"><a href="${voltaLogin()}">Voltar para entrar</a></p></div>`;
});
act('senhaCod', async () => { const i = document.querySelector('[data-form=novaSenha] [name=email]'); if (!i.reportValidity()) return; await db.fn('conta', { action: 'esqueci_senha', email: i.value }); LOGIN.espera = Date.now() + 60000; contar('btCode'); toast('Se este e-mail tiver conta, o código chega em instantes.', 'ok'); });
onForm('novaSenha', async d => {
  if (d.password !== d.password2) throw new Error('As senhas não conferem.');
  await db.fn('conta', { action: 'redefinir_senha', email: d.email, code: d.code, password: d.password });
  voltarAoLogin({ email: d.email, aviso: 'Senha redefinida. Entre com a senha nova.', para: voltaLogin() });
});
