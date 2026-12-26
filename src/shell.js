/* ===== ConsultaOn · moldura (topo, menu, sino) ===== */
const NAV_STAFF = [
  ['painel', 'home', 'Início'], ['agenda', 'cal', 'Agenda'], ['pacientes', 'users', 'Pacientes'], ['financeiro', 'money', 'Financeiro'], ['avaliacoes', 'star', 'Avaliações'], ['testar-sala', 'video', 'Testar áudio e vídeo'],
  ['-', 'Meu consultório'], ['meu-consultorio', 'brush', 'Marca e página'], ['servicos', 'tag', 'Consultas e valores'], ['horarios', 'clock', 'Horários'], ['pagamentos', 'card', 'Regras de pagamento'], ['google', 'globe', 'Google: agenda e e-mail'], ['plano', 'shield', 'Meu plano'],
];
let NOTIF = { list: [], unread: 0, at: 0 };
async function loadNotif(force) {
  if (!isStaff()) return;
  if (!force && Date.now() - NOTIF.at < 20000) return;
  try { const l = await db.list('notifications', { eq: { clinic_id: S.clinic.id }, order: 'created_at.desc', limit: 30 }); NOTIF = { list: l, unread: l.filter(n => !n.read_at).length, at: Date.now() }; } catch { }
}
function brandBlock() {
  if (isStaff() && S.clinic) return html`<a class="logo" href="#/painel">${S.clinic.logo_path ? html`<img class="clogo" src="${db.publicUrl(S.clinic.logo_path)}" alt="">` : html`<span class="cmark">${initials(S.clinic.doctor_name)}</span>`}<span class="cname">${S.clinic.name}</span></a>`;
  const pc = S.user && !S.member && S.pclinic;
  if (pc) return html`<a class="logo" href="#/minha-area">${pc.logo_path ? html`<img class="clogo" src="${db.publicUrl(pc.logo_path)}" alt="">` : html`<span class="cmark">${initials(pc.doctor_name)}</span>`}<span class="cname">${pc.name}</span></a>`;
  return html`<a class="logo" href="${S.user ? homeOf() : '#/'}"><img class="brandlogo" src="/logo.png" alt="ConsultaOn · Conecte seu consultório ao mundo."></a>`;
}
function shell(body, nav) {
  const staff = isStaff();
  const key = String(nav).replace(/^\//, '').split('/')[0];
  const side = staff ? html`<nav class="side">
      ${NAV_STAFF.map(n => n[0] === '-' ? html`<div class="label">${n[1]}</div>` : html`<a href="#/${n[0]}" class="${key === n[0] ? 'on' : ''}">${icon(n[1])}<span>${n[2]}</span></a>`)}
      ${S.master ? html`<div class="label">Plataforma</div><a href="#/master" class="${key === 'master' ? 'on' : ''}">${icon('globe')}<span>Painel master</span></a><a href="#/auditoria" class="${key === 'auditoria' ? 'on' : ''}">${icon('shield')}<span>Auditoria e Uso</span></a>` : ''}
      <div class="sep"></div>
      <a href="#/m/${S.clinic.slug}" target="_blank">${icon('ext')}<span>Ver minha página</span></a>
      <a href="#" data-act="logout">${icon('logout')}<span>Sair</span></a>
      <div class="powered">${LOGO_MARK()} ConsultaOn</div>
    </nav><div class="scrim" data-act="menu"></div>` : '';
  after(() => netPill());
  if (staff) after(async () => { await loadNotif(); const d = document.getElementById('bellDot'); if (d) { d.textContent = NOTIF.unread; d.classList.toggle('hidden', !NOTIF.unread); } });
  return html`<header class="topbar">
      ${staff ? html`<button class="iconbtn only-m" data-act="menu" aria-label="Menu">${icon('menu')}</button>` : ''}
      ${brandBlock()}<span class="sp"></span>${S.user ? html`<button class="netpill" id="netpill" data-act="netInfo" hidden></button>` : ''}
      ${staff ? html`<button class="iconbtn" data-act="bell" aria-label="Avisos">${icon('bell')}<span class="dot hidden" id="bellDot"></span></button>` : ''}
      ${S.master && !staff ? html`<a class="btn ghost sm" href="#/master">Master</a><a class="btn ghost sm" href="#/auditoria">Auditoria e Uso</a>` : ''}
      ${S.user && !staff ? html`<button class="btn ghost sm" data-act="logout">${icon('logout')} Sair</button>` : ''}
      ${!S.user ? html`<a class="btn ghost sm" href="#/entrar">Entrar</a>` : ''}
    </header>
    ${staff && S.clinic && !clinicOpen(S.clinic) ? html`<div class="banner bad">Sua página de agendamento está fora do ar (${S.clinic.plan_status === 'suspenso' ? 'plano suspenso' : 'período de teste encerrado'}). <a href="#/plano">Ver meu plano</a></div>` : ''}
    <div class="shell ${staff ? '' : 'noside'}">${side}<main>${body}</main></div>
    <footer class="foot">ConsultaOn · Conecte seu consultório ao mundo. · <a href="/privacidade" target="_blank">Privacidade</a> · <a href="/termos" target="_blank">Termos</a> · Ideia e Criação: HarrisonCosta@2026</footer>`;
}
const clinicOpen = c => c.plan_status === 'ativo' || (c.plan_status === 'teste' && (!c.trial_until || new Date(c.trial_until) > new Date()));

act('bell', async () => {
  await loadNotif(true);
  const ago = t => { const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : fDate(t); };
  const m = modal('Avisos', String(html`
    ${NOTIF.list.length ? html`<div class="list">${NOTIF.list.map(n => html`<a class="li ${n.read_at ? '' : 'unread'}" href="${n.link || '#/painel'}" data-nid="${n.id}"><span class="grow"><span class="t">${n.text}</span><span class="tiny muted">${ago(n.created_at)}</span></span>${icon('chev')}</a>`)}</div>
      <div class="row end" style="margin-top:12px"><button class="btn sm" data-act="notifReadAll">Marcar todos como lidos</button><button class="btn sm" data-act="notifClear">Apagar lidos</button></div>`
      : html`<div class="empty">${icon('bell')}<div>Nenhum aviso por enquanto.</div></div>`}`));
  m.querySelectorAll('[data-nid]').forEach(a => a.addEventListener('click', () => { db.update('notifications', { id: a.dataset.nid }, { read_at: new Date().toISOString() }).catch(() => { }); closeModal(); }));
});
act('notifReadAll', async () => { await db.req(`/rest/v1/notifications?clinic_id=eq.${S.clinic.id}&read_at=is.null`, { method: 'PATCH', body: { read_at: new Date().toISOString() } }); NOTIF.at = 0; closeModal(); router(); });
act('notifClear', async () => { await db.req(`/rest/v1/notifications?clinic_id=eq.${S.clinic.id}&read_at=not.is.null`, { method: 'DELETE' }); NOTIF.at = 0; closeModal(); router(); });
setInterval(async () => { if (isStaff() && !document.hidden) { await loadNotif(true); const d = document.getElementById('bellDot'); if (d) { d.textContent = NOTIF.unread; d.classList.toggle('hidden', !NOTIF.unread); } } }, 30000);
