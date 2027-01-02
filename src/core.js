/* ===== PsiCuidar · núcleo: utilitários, dados, login, roteador ===== */
'use strict';
const CFG = window.MC_CONFIG || { url: '', key: '', ice: [] };

/* ---------- HTML seguro ---------- */
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const raw = s => new Raw(String(s ?? ''));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fv = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(fv).join('') : (v === null || v === undefined || v === false) ? '' : esc(v);
function html(strings, ...vals) { let o = ''; strings.forEach((s, i) => { o += s; if (i < vals.length) o += fv(vals[i]); }); return new Raw(o); }

/* ---------- ícones ---------- */
const IC = {
  home: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z', cal: 'M4 5h16v16H4zM4 9h16M8 3v4M16 3v4', users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', money: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9v.01M18 15v.01',
  video: 'M15 10l5-3v10l-5-3zM3 6h12v12H3z', star: 'M12 2l3 7 7 .6-5.4 4.7 1.7 7L12 17.6 5.7 21.3l1.7-7L2 9.6 9 9z', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  brush: 'M18.4 2.6a2 2 0 0 1 3 3L11 16l-4 1 1-4zM7 17c-2 0-4 1.5-4 4 2 0 4-.5 5-2', tag: 'M3 12V3h9l9 9-9 9zM7.5 7.5h.01', card: 'M2 5h20v14H2zM2 10h20M6 15h4',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15l1.6 2.8-2.2 2.2-2.8-1.6-1.5.8-.8 3h-3.1l-.8-3-1.5-.8-2.8 1.6-2.2-2.2L4.6 15l-.6-1.5-3-.8v-3.1l3-.8.6-1.5L3 4.6 5.2 2.4 8 4l1.5-.6.8-3h3.1l.8 3 1.5.6 2.8-1.6 2.2 2.2L19.4 8l.6 1.5 3 .8v3.1l-3 .8z',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0', menu: 'M3 6h18M3 12h18M3 18h18', x: 'M18 6 6 18M6 6l12 12', plus: 'M12 5v14M5 12h14',
  back: 'M19 12H5M12 19l-7-7 7-7', chev: 'M9 18l6-6-6-6', chevl: 'M15 18l-6-6 6-6', check: 'M20 6 9 17l-5-5', file: 'M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6',
  up: 'M12 19V5M5 12l7-7 7 7', down: 'M12 3v12M7 10l5 5 5-5M5 21h14', trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6', edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z',
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  wa: 'M3 21l1.7-5A9 9 0 1 1 8 19.3zM9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.4-2-1-1 .8a4 4 0 0 1-2-2l.8-1-1-2z', logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', micoff: 'M3 3l18 18M9 9v3a3 3 0 0 0 5 2.2M15 9.3V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.5 5.4M19 11a7 7 0 0 1-.6 2.8M12 18v3',
  cam: 'M15 10l5-3v10l-5-3zM3 6h12v12H3z', camoff: 'M3 3l18 18M15 10l5-3v10l-5-3M10 6h5v5M3 6v12h12', phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
  screen: 'M2 4h20v13H2zM8 21h8M12 17v4', flip: 'M3 7h13l-3-3M21 17H8l3 3', chat: 'M21 12a8 8 0 0 1-11.8 7L3 21l2-5.6A8 8 0 1 1 21 12z', send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20', search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  heart: 'M12 20.5S3 15 3 8.8A4.8 4.8 0 0 1 12 6.5a4.8 4.8 0 0 1 9 2.3C21 15 12 20.5 12 20.5z', repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z', lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', note: 'M4 4h16v16H4zM8 9h8M8 13h8M8 17h5', sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z', ext: 'M14 3h7v7M21 3l-9 9M19 14v7H3V5h7',
};
const icon = (n, cls = '') => raw(`<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[n] || IC.file}"/></svg>`);
/* identidade do sistema: vem do banco (o servidor já entrega na página) e é editada em Administração */
const SYS_PADRAO = { system_name: 'PsiCuidar', slogan: 'Cuidado psicológico, perto de você.', hero_title: 'Atendimento psicológico online, com sigilo e cuidado.', hero_text: 'Agenda, sessões por vídeo, prontuário e documentos num só lugar. Para quem atende e para quem é atendido.', color_primary: '#2F3F8F', color_accent: '#7B68B5', logo_path: null, icon_path: null, contact_email: 'mh.cuidarsaude@gmail.com', support_whatsapp: null, footer_creation: 'Criação e desenvolvimento: Mh.cuidarsaude@gmail.com', footer_idea: 'Ideia: FÁBIO RIBEIRO ARAÚJO / PSICÓLOGO', footer_text: '', show_slogan: true, show_creation: true, show_idea: true, show_contact: false };
const SYS = { ...SYS_PADRAO, ...(CFG.brand || {}) };
const sysIcon = (s = SYS) => s.icon_path ? db.publicUrl(s.icon_path) : '/icon.svg';
const LOGO_MARK = () => html`<img class="mk" src="${sysIcon()}" alt="">`;
const sysLogo = (cls = 'brandlogo', s = SYS) => s.logo_path ? html`<img class="${cls}" src="${db.publicUrl(s.logo_path)}" alt="${s.system_name}">`
  : s.system_name === 'PsiCuidar' && !s.icon_path ? html`<img class="${cls}" src="/logo.svg" alt="PsiCuidar">`
  : html`<span class="wordlogo ${cls === 'authlogo' ? 'big' : ''}"><img src="${sysIcon(s)}" alt=""><b>${s.system_name}</b></span>`;
/* créditos e contato do rodapé, iguais em todas as páginas */
const sysCredits = (s = SYS) => { const l = [s.show_creation && s.footer_creation, s.show_idea && s.footer_idea].filter(Boolean).join(' · ');
  return html`${l ? html`<br>${l}` : ''}${s.footer_text ? html`<br>${s.footer_text}` : ''}${s.show_contact ? html`<br>Contato: <a href="mailto:${s.contact_email}">${s.contact_email}</a>${s.support_whatsapp ? html` · <a href="https://wa.me/${s.support_whatsapp.length > 11 ? '' : '55'}${s.support_whatsapp}" target="_blank" rel="noopener">WhatsApp</a>` : ''}` : ''}`; };
const sysFooter = (s = SYS) => html`${s.system_name}${s.show_slogan && s.slogan ? ' · ' + s.slogan : ''} · <a href="/privacidade" target="_blank">Privacidade</a> · <a href="/termos" target="_blank">Termos</a>${sysCredits(s)}`;

/* ---------- formatação ---------- */
const BRL = n => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pad = n => String(n).padStart(2, '0');
const toDate = v => v instanceof Date ? v : new Date(v);
const ymd = d => { d = toDate(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const parseYmd = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const fDate = v => { if (!v) return ''; const d = String(v).length === 10 ? parseYmd(v) : toDate(v); return d.toLocaleDateString('pt-BR'); };
const fTime = v => { const d = toDate(v); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fDT = v => `${fDate(v)} às ${fTime(v)}`;
const WD = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const WDS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const fLong = d => { d = toDate(d); return `${WD[d.getDay()]}, ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })}`; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const onlyDigits = s => String(s || '').replace(/\D/g, '');
const fPhone = p => { const d = onlyDigits(p).replace(/^55(?=\d{10,11}$)/, ''); if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; return p || ''; };
const fCPF = c => { const d = onlyDigits(c); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : (c || ''); };
const cpfValid = c => { const d = onlyDigits(c); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false; const calc = n => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; }; return calc(9) === +d[9] && calc(10) === +d[10]; };
const waLink = (phone, text) => { let p = onlyDigits(phone); if (p && p.length <= 11) p = '55' + p; return `https://wa.me/${p}?text=${encodeURIComponent(text || '')}`; };
const initials = n => String(n || '?').trim().split(/\s+/).filter(w => !/^(dr|dra|de|da|do|das|dos|e)\.?$/i.test(w)).map(w => w[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('').toUpperCase() || '?';
const uid = () => crypto.randomUUID();
const sum = (arr, f) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const siteUrl = p => location.origin + '/#' + p;

/* ---------- armazenamento local ---------- */
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem(k); } catch { } },
};

/* ---------- sessão: normal (todas as abas) ou só nesta aba (?aba=1 na tela de entrar) ---------- */
const TAB = { on() { try { return sessionStorage.getItem('psi_tab') === '1'; } catch { return false; } } };
const AUTH = {
  get() { try { if (TAB.on()) { const v = sessionStorage.getItem('psi_auth'); return v ? JSON.parse(v) : null; } } catch { } return LS.get('psi_auth'); },
  set(v) { if (TAB.on()) { try { sessionStorage.setItem('psi_auth', JSON.stringify(v)); return; } catch { } } LS.set('psi_auth', v); },
  del() { if (TAB.on()) { try { sessionStorage.removeItem('psi_auth'); return; } catch { } } LS.del('psi_auth'); },
};

/* ---------- erros em português ---------- */
function traduzErro(m) {
  const s = String(m || '');
  if (/Invalid login credentials/i.test(s)) return 'E-mail ou senha incorretos.';
  if (/Email not confirmed/i.test(s)) return 'E-mail ainda não confirmado.';
  if (/JWT expired|invalid JWT/i.test(s)) return 'Sua sessão expirou. Entre de novo.';
  if (/row-level security|permission denied/i.test(s)) return 'Você não tem permissão para isso.';
  if (/duplicate key/i.test(s)) return 'Esse registro já existe.';
  if (/Failed to fetch|NetworkError/i.test(s)) return 'Sem conexão com a internet.';
  return s;
}

/* ---------- Supabase (REST puro, sem bibliotecas) ---------- */
const db = {
  async req(path, opt = {}, retry = true) {
    const isToken = path.startsWith('/auth/v1/token');
    let auth = AUTH.get();
    /* login perto de vencer (ou vencido): renova antes de chamar, para não cair na tela de entrar */
    if (retry && !isToken && auth?.refresh_token && auth.expires_at && auth.expires_at - Date.now() < 60e3 && navigator.onLine) { await Auth.refresh(); auth = AUTH.get(); }
    const headers = { apikey: CFG.key, 'Content-Type': 'application/json', ...(opt.headers || {}) };
    if (auth?.access_token) headers.Authorization = 'Bearer ' + auth.access_token;
    let res;
    /* conexão que não responde conta como sem internet, para a tela não ficar esperando */
    const corta = opt.rawBody || !AbortSignal.timeout ? undefined : AbortSignal.timeout(path.startsWith('/functions/') ? 40000 : 15000);
    try { res = await fetch(CFG.url + path, { method: opt.method || 'GET', headers, signal: corta, body: opt.rawBody || (opt.body !== undefined ? JSON.stringify(opt.body) : undefined) }); }
    catch { const e = new Error('Sem conexão com a internet.'); e.net = true; throw e; }
    let txt; try { txt = await res.text(); } catch { const e = new Error('Sem conexão com a internet.'); e.net = true; throw e; } let data = null; try { data = txt ? JSON.parse(txt) : null; } catch { data = txt; }
    /* login vencido: o Supabase responde 401 (REST) ou 403 "bad_jwt / token is expired" (/auth/v1/user) */
    const expired = res.status === 401 || (res.status === 403 && /bad_jwt|expired|invalid claims/i.test(typeof data === 'string' ? data : JSON.stringify(data || '')));
    if (expired && retry && !isToken && auth?.refresh_token) { if (await Auth.refresh()) return db.req(path, opt, false); }
    if (!res.ok) { const err = new Error(traduzErro(data?.error || data?.msg || data?.message || data?.error_description || ('Erro ' + res.status))); err.status = res.status; err.raw = String(data?.msg || data?.message || data?.error_description || ''); throw err; }
    return data;
  },
  qs(q = {}) {
    const p = new URLSearchParams(); p.set('select', q.select || '*');
    const add = (op, obj) => Object.entries(obj || {}).forEach(([k, v]) => p.append(k, `${op}.${v}`));
    add('eq', q.eq); add('neq', q.neq); add('gte', q.gte); add('lte', q.lte); add('lt', q.lt); add('gt', q.gt); add('ilike', q.ilike);
    Object.entries(q.in || {}).forEach(([k, v]) => p.append(k, `in.(${v.join(',')})`));
    Object.entries(q.is || {}).forEach(([k, v]) => p.append(k, `is.${v}`));
    if (q.or) p.set('or', q.or);
    if (q.order) p.set('order', q.order); if (q.limit) p.set('limit', q.limit);
    return p.toString();
  },
  list: (t, q) => db.req(`/rest/v1/${t}?${db.qs(q)}`),
  async one(t, q) { const r = await db.list(t, { ...q, limit: 1 }); return r[0] || null; },
  async insert(t, row) { const r = await db.req(`/rest/v1/${t}`, { method: 'POST', body: row, headers: { Prefer: 'return=representation' } }); return Array.isArray(row) ? r : r[0]; },
  async upsert(t, row, onConflict) { const r = await db.req(`/rest/v1/${t}${onConflict ? '?on_conflict=' + onConflict : ''}`, { method: 'POST', body: row, headers: { Prefer: 'return=representation,resolution=merge-duplicates' } }); return r[0]; },
  async update(t, eq, patch) { const r = await db.req(`/rest/v1/${t}?${db.qs({ eq })}`, { method: 'PATCH', body: patch, headers: { Prefer: 'return=representation' } }); return r[0]; },
  remove: (t, eq) => db.req(`/rest/v1/${t}?${db.qs({ eq })}`, { method: 'DELETE' }),
  rpc: (fn, args = {}) => db.req(`/rest/v1/rpc/${fn}`, { method: 'POST', body: args }),
  fn: (name, body) => db.req(`/functions/v1/${name}`, { method: 'POST', body }),
  async upload(bucket, path, file) {
    await db.req(`/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', rawBody: file, headers: { 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'true' } });
    return path;
  },
  async signed(path, sec = 3600) { const r = await db.req(`/storage/v1/object/sign/arquivos/${path.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', body: { expiresIn: sec } }); return CFG.url + '/storage/v1' + r.signedURL; },
  async delFile(bucket, path) { try { await db.req(`/storage/v1/object/${bucket}`, { method: 'DELETE', body: { prefixes: [path] } }); } catch { } },
  publicUrl: path => path ? `${CFG.url}/storage/v1/object/public/marcas/${path}` : '',
};

/* ---------- aprovação do cadastro pelo administrador master ----------
   Cadastro novo nasce pendente (coluna clinics.approval, que só o master altera). O banco também barra:
   consultório não aprovado não lê nem grava dado nenhum. */
const clinicApproval = c => c ? (c.approval || 'pendente') : 'aprovado';
function approvalMessage(status) {
  if (status === 'recusado') return 'Seu cadastro no ' + SYS.system_name + ' não foi aprovado. Se você acha que houve engano, fale com o suporte.';
  return 'Seu cadastro está em análise. Conferimos o seu CRP e, assim que for aprovado, você entra normalmente com seu e-mail e senha.';
}
function approvalBlocked(c) { const s = clinicApproval(c); return s === 'aprovado' ? null : s; }

/* ---------- auditoria de acesso e uso (só o master lê; ver #/auditoria) ----------
   Registra no banco (função auditoria_registrar, migração 014) quem entrou,
   quem tentou e não conseguiu e o uso da equipe. Só metadado: nunca senha,
   token nem dado de paciente. Falha ao registrar nunca quebra a tela: sem a
   migração aplicada no Supabase, o registro simplesmente não acontece. */
/* auditoria:inicio */
function dispositivoResumido(ua) {
  const u = String(ua || '');
  if (!u) return null;
  const tipo = /iPhone|Android.*Mobile|Mobile/i.test(u) ? 'celular' : /iPad|Tablet/i.test(u) ? 'tablet' : 'computador';
  const nav = /Edg\//.test(u) ? 'Edge' : /OPR\/|Opera/.test(u) ? 'Opera' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'navegador';
  const so = /iPhone|iPad|iOS/.test(u) ? 'iOS' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Macintosh|Mac OS/.test(u) ? 'macOS' : /Linux/.test(u) ? 'Linux' : '';
  return [tipo, nav, so].filter(Boolean).join(' · ');
}
/* só chaves conhecidas e valor simples: senha/token/telefone não têm como ir */
function detalheAuditoriaLimpo(d) {
  const out = {};
  for (const k of ['motivo', 'origem', 'tela', 'canal', 'clinic_id', 'consulta_id', 'status', 'acao']) {
    const v = d?.[k];
    if (typeof v === 'string') out[k] = v.slice(0, 160);
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  }
  return out;
}
/* telas principais da equipe que viram evento de uso (paciente não gera) */
function telaAuditoria(path) {
  const t = { '/painel': 'inicio', '/agenda': 'agenda', '/pacientes': 'pacientes', '/financeiro': 'financeiro',
    '/avaliacoes': 'avaliacoes', '/meu-consultorio': 'marca_e_pagina', '/servicos': 'consultas_e_valores',
    '/horarios': 'horarios', '/pagamentos': 'regras_de_pagamento', '/contrato': 'contrato',
    '/master': 'painel_master' }[path];
  return t || null;
}
/* auditoria:fim */
const AUD_ULTIMO = {};
function sessaoAuditoria() {
  try {
    let v = sessionStorage.getItem('psi_aud_sess');
    if (!v) { v = uid(); sessionStorage.setItem('psi_aud_sess', v); }
    return v;
  } catch { return null; }
}
function registrarAuditoria(tipo, detalhe = {}, email = null) {
  try {
    /* tela/agenda repetida em poucos minutos vira um evento só */
    if (tipo === 'tela_visitada' || tipo === 'agenda_aberta') {
      const k = tipo + ':' + (detalhe.tela || '');
      if (Date.now() - (AUD_ULTIMO[k] || 0) < 5 * 60000) return Promise.resolve();
      AUD_ULTIMO[k] = Date.now();
    }
    return db.rpc('auditoria_registrar', {
      p_tipo: tipo, p_detalhe: detalheAuditoriaLimpo(detalhe),
      p_dispositivo: dispositivoResumido(navigator.userAgent),
      p_sessao: sessaoAuditoria(), p_email: email,
    }).catch(() => { });
  } catch { return Promise.resolve(); }
}

/* ---------- login ---------- */
const S = { user: null, clinic: null, member: null, master: false, patients: [], ready: false };
const Auth = {
  save(d) { AUTH.set({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000 }); },
  async login(email, password) {
    let d;
    try {
      d = await db.req('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email.trim().toLowerCase(), password } });
    } catch (e) {
      registrarAuditoria('login_falha', { motivo: e.net ? 'sem_conexao' : 'credenciais', origem: 'entrar' }, email.trim().toLowerCase());
      throw e;
    }
    await Auth.finish(d, 'entrar');
  },
  /* mesma conferência para senha e biometria: conta pendente, recusada ou suspensa não passa */
  async finish(d, origem) {
    await Auth._wipe;
    Auth.save(d); await loadSession(true);
    const blocked = !S.master && S.member ? approvalBlocked(S.clinic) : null;
    if (blocked) {
      registrarAuditoria('login_falha', { motivo: blocked === 'recusado' ? 'cadastro_recusado' : 'aguardando_aprovacao', origem });
      if (!S.patients.length) { clearSession(); throw new Error(approvalMessage(blocked)); }
      S.member = null; S.clinic = null; throw new Error(approvalMessage(blocked) + ' Você continua podendo usar sua área de paciente.');
    }
    registrarAuditoria('login_sucesso', { origem });
  },
  /* uma renovação por vez: várias chamadas em paralelo esperam a mesma (o refresh_token é de uso único) */
  _ref: null,
  refresh() {
    if (Auth._ref) return Auth._ref;
    const a = AUTH.get(); if (!a?.refresh_token) return Promise.resolve(false);
    Auth._ref = (async () => {
      try { const d = await db.req('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: a.refresh_token } }, false); if (AUTH.get()?.refresh_token !== a.refresh_token) return !!AUTH.get(); Auth.save(d); return true; } // saiu enquanto renovava: não volta a entrar
      catch (e) {
        if (AUTH.get()?.refresh_token && AUTH.get().refresh_token !== a.refresh_token) return true; // outra aba já renovou
        if (!e.net) AUTH.del(); return false;
      } // sem internet: mantém o login guardado para tentar depois
      finally { setTimeout(() => { Auth._ref = null; }, 0); }
    })();
    return Auth._ref;
  },
  _wipe: null,
  /* sair: a tela de entrar aparece na hora; avisar o servidor e apagar a cópia do aparelho seguem por trás, sem ninguém esperar */
  logout() {
    /* a tela muda primeiro; o texto digitado no último instante termina de ser salvo por trás, e só então o acesso é apagado */
    const tk = AUTH.get()?.access_token, name = 'psicuidar_off_' + IDB.uid(), d = IDB._name === name ? IDB._db : null, falta = Object.keys(SAVE_T).length ? flushSaves() : null;
    if (tk) registrarAuditoria('logout', { origem: 'sair' });
    const fim = () => { if (tk) fetch(CFG.url + '/auth/v1/logout?scope=local', { method: 'POST', keepalive: true, headers: { apikey: CFG.key, Authorization: 'Bearer ' + tk } }).catch(() => { }); };
    if (falta) LS.set('psi_saindo', 1); else { AUTH.del(); fim(); }
    Auth.saiu(!!falta);
    return Auth._wipe = (async () => { if (falta) { await falta.catch(() => { }); AUTH.del(); LS.del('psi_saindo'); fim(); } await wipeLocal(name, d); })();
  },
  saiu(manter) { const a = manter ? AUTH.get() : null; clearSession(); if (a) AUTH.set(a); document.body.classList.remove('menu-open'); Object.assign(LOGIN, { email: '', aviso: '', slug: '' }); history.replaceState(null, '', '#/entrar'); router(); },
};
/* dados sigilosos: ao sair, a cópia offline deste aparelho é apagada (menos se ainda houver algo por enviar) */
async function wipeLocal(name = 'psicuidar_off_' + IDB.uid(), d = IDB._name === name ? IDB._db : null) {
  try {
    await LOCKP; d ||= await new Promise((r, x) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); q.onerror = () => x(q.error); });
    if (d.objectStoreNames.contains('outbox')) { const t = d.transaction(['outbox', 'failed']); if (await IDB.req(t.objectStore('outbox').count()) + await IDB.req(t.objectStore('failed').count())) return; }
    d.close(); if (IDB._db === d) { IDB._db = null; IDB._name = ''; Vault._k = null; }
    indexedDB.deleteDatabase('psicuidar_off_anon');
    await new Promise(r => { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = q.onblocked = () => r(); });
  } catch { }
}
/* saiu em uma aba: as outras abas da mesma conta também voltam para a tela de entrar */
window.addEventListener('storage', e => { if (e.key === 'psi_auth' && !e.newValue && S.user && !TAB.on()) Auth.saiu(); });
async function loadSession(force) {
  if (S.ready && !force) return;
  S.ready = true;
  if (!force && LS.get('psi_saindo')) { if (AUTH.get()) Auth._wipe = wipeLocal(); AUTH.del(); LS.del('psi_saindo'); } // página fechada no meio da saída: continua fora
  if (!AUTH.get()) return;
  const sessKey = () => 'psi_sess' + (TAB.on() ? '_tab' : '');
  try { S.user = await db.req('/auth/v1/user'); }
  catch (e) {
    /* sem internet: continua com a última sessão guardada neste aparelho */
    const cached = e.net || e.status >= 500 ? LS.get(sessKey()) : null;
    if (cached) { Object.assign(S, cached); applyBrand(S.clinic || S.pclinic); return; }
    if (!e.net) AUTH.del();
    S.user = null; return;
  }
  try {
    const [mem, adm, pats] = await Promise.all([
      db.list('clinic_members', { eq: { user_id: S.user.id } }),
      db.list('platform_admins', {}).catch(() => []),
      db.list('patients', { eq: { user_id: S.user.id }, select: 'id,clinic_id,name,social_name,cpf,birth_date,phone,email,emergency_name,emergency_phone,session_city,guardian_name,guardian_cpf,guardian_phone' }),
    ]);
    S.master = adm.length > 0; S.member = mem[0] || null; S.patients = pats;
    S.clinic = S.member ? await db.one('clinics', { eq: { id: S.member.clinic_id } }) : null;
    S.pclinic = !S.member && pats.length ? await db.one('clinics', { eq: { id: pats[0].clinic_id } }).catch(() => null) : null;
    LS.set(sessKey(), { user: S.user, master: S.master, member: S.member, patients: S.patients, clinic: S.clinic, pclinic: S.pclinic });
  } catch (e) { const c = LS.get(sessKey()); if (c) Object.assign(S, c); }
  applyBrand(S.clinic || S.pclinic);
  if (typeof Sync !== 'undefined') { Sync.count().then(n => { if (n && navigator.onLine) Sync.flush(); }); setTimeout(() => offWarm(), 1500); }
}
function clearSession() { AUTH.del(); LS.del('psi_sess'); LS.del('psi_sess_tab'); Object.assign(S, { user: null, clinic: null, pclinic: null, member: null, master: false, patients: [] }); applyBrand(null); }
const isStaff = () => !!S.member;
const isPatient = () => !!S.user && !S.member;

/* ---------- marca do consultório (cores e logo) ---------- */
function shade(hex, f) { const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255; const t = f < 0 ? 0 : 255, p = Math.abs(f); r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b); return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1); }
function applyBrand(c) {
  const r = document.documentElement.style;
  const p = c?.color_primary || SYS.color_primary, a = c?.color_accent || SYS.color_accent;
  r.setProperty('--brand', p); r.setProperty('--brand-600', shade(p, -0.18)); r.setProperty('--brand-50', shade(p, 0.92)); r.setProperty('--brand-100', shade(p, 0.82));
  r.setProperty('--navy', shade(p, -0.32)); r.setProperty('--accent', a); r.setProperty('--accent-50', shade(a, 0.9));
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', p);
}

/* ---------- roteador ---------- */
const ROUTES = [];
function route(pattern, fn, opts = {}) { const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$'); ROUTES.push({ re, keys, fn, opts }); }
const go = h => { if (location.hash === h) router(); else location.hash = h; };
const AFTER = [];
const after = f => AFTER.push(f);
let ROUTE_SEQ = 0;
async function router() {
  const seq = ++ROUTE_SEQ;
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  const q = new URLSearchParams(qs || '');
  await loadSession();
  const blocked = S.user && !S.master && S.member ? approvalBlocked(S.clinic) : null;
  if (blocked && S.patients.length) { S.member = null; S.clinic = null; toast(approvalMessage(blocked), 'bad'); }
  else if (blocked) {
    if (navigator.onLine) await wipeLocal();
    clearSession();
    if (path === '/entrar') { if (!q.get('aviso')) { go('#/entrar?aviso=' + blocked); return; } }
    else if (path !== '/criar-conta' && !path.startsWith('/m/')) { go('#/entrar?aviso=' + blocked); return; }
  }
  let m = null, r = null;
  for (const x of ROUTES) { m = path.match(x.re); if (m) { r = x; break; } }
  if (!r) { go(S.user ? homeOf() : '#/'); return; }
  const params = {}; r.keys.forEach((k, i) => params[k] = decodeURIComponent(m[i + 1]));
  if (r.opts.need === 'staff' && !isStaff()) { go(S.user ? homeOf() : '#/entrar'); return; }
  if (r.opts.need === 'master' && !S.master) { go(S.user ? homeOf() : '#/entrar'); return; }
  if (r.opts.need === 'user' && !S.user) { go('#/entrar?volta=' + encodeURIComponent(location.hash)); return; }
  if (S.user && (isStaff() || S.master)) {
    const tela = telaAuditoria(path);
    if (tela === 'agenda') registrarAuditoria('agenda_aberta', { tela });
    else if (tela) registrarAuditoria('tela_visitada', { tela });
  }
  AFTER.length = 0; closeModal(true); window.__leave?.();
  const app = document.getElementById('app');
  if (!app.innerHTML) app.innerHTML = '<div class="loading"><span class="spin"></span></div>';
  let body;
  try { body = await r.fn(params, q); }
  catch (e) { console.error(e); body = html`<div class="card"><h2>Não deu para abrir esta página</h2><p class="muted">${e.message}</p><button class="btn" data-act="reload">Tentar de novo</button></div>`; }
  if (seq !== ROUTE_SEQ) return;
  if (r.opts.shell === false) app.innerHTML = String(body);
  else app.innerHTML = String(shell(body, r.opts.nav || path));
  window.scrollTo(0, 0);
  AFTER.splice(0).forEach(f => { try { f(); } catch (e) { console.error(e); } });
}
function homeOf() { return S.master && !S.member ? '#/master' : isStaff() ? '#/painel' : '#/minha-area'; }

/* ---------- eventos delegados ---------- */
const ACTS = {}, FORMS = {};
const act = (n, f) => ACTS[n] = f;
const onForm = (n, f) => FORMS[n] = f;
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const f = ACTS[el.dataset.act]; if (!f) return;
  e.preventDefault();
  if (el.dataset.busy) return; el.dataset.busy = '1'; el.classList.add('busy');
  try { await f(el, e); } catch (err) { console.error(err); toast(err.message || String(err), 'bad'); }
  finally { delete el.dataset.busy; el.classList.remove('busy'); }
});
document.addEventListener('submit', async e => {
  const form = e.target.closest('form[data-form]'); if (!form) return;
  e.preventDefault();
  const f = FORMS[form.dataset.form]; if (!f) return;
  const data = Object.fromEntries(new FormData(form).entries());
  form.querySelectorAll('input[type=checkbox]').forEach(c => { data[c.name] = c.checked; });
  const btn = form.querySelector('[type=submit],button:not([type])');
  if (form.dataset.busy) return; form.dataset.busy = '1'; btn?.classList.add('busy');
  try { await f(data, form); } catch (err) { console.error(err); const box = form.querySelector('.formerr'); if (box) { box.textContent = err.message; box.classList.remove('hidden'); } else toast(err.message, 'bad'); }
  finally { delete form.dataset.busy; btn?.classList.remove('busy'); }
});
act('reload', () => router());
act('back', () => history.back());
act('logout', async () => { if (S.user && (!navigator.onLine || Sync.offline) && !await confirmBox('Você está sem internet. Se sair agora, só consegue entrar de novo quando a conexão voltar.', 'Sair mesmo assim', true)) return; await Auth.logout(); });
act('copy', async el => { await navigator.clipboard.writeText(el.dataset.text); toast('Copiado!', 'ok'); if (isStaff() && String(el.dataset.text).includes('/#/m/')) registrarAuditoria('link_compartilhado', { canal: 'copiar' }); });
document.addEventListener('click', e => {
  const a = e.target.closest('a[href*="wa.me/?text="]');
  if (a && isStaff() && /%2F%23%2Fm%2F/i.test(a.getAttribute('href') || '')) registrarAuditoria('link_compartilhado', { canal: 'whatsapp' });
});
act('menu', () => document.body.classList.toggle('menu-open'));
window.addEventListener('hashchange', () => { document.body.classList.remove('menu-open'); router(); });

/* ---------- toast e modal ---------- */
function toast(msg, kind = '') {
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg;
  document.getElementById('toasts').appendChild(t); setTimeout(() => t.classList.add('out'), 4200); setTimeout(() => t.remove(), 4700);
}
function modal(title, body, { wide = false } = {}) {
  closeModal(true);
  const m = document.createElement('div'); m.id = 'modal'; m.className = 'modal-wrap';
  m.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><div class="modal-h"><h2>${esc(title)}</h2><button class="iconbtn" data-act="closeModal" aria-label="Fechar">${icon('x')}</button></div><div class="modal-b">${body}</div></div>`;
  m.addEventListener('click', e => { if (e.target === m) closeModal(); });
  document.body.appendChild(m); document.body.classList.add('noscroll');
  setTimeout(() => m.querySelector('input:not([type=hidden]),select,textarea')?.focus(), 50);
  return m;
}
function closeModal(silent) { document.getElementById('modal')?.remove(); document.body.classList.remove('noscroll'); }
act('closeModal', () => closeModal());
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
function confirmBox(text, okLabel = 'Confirmar', danger = false) {
  return new Promise(res => {
    const m = modal('Confirmar', `<p>${esc(text)}</p><div class="row end"><button class="btn" data-x="0">Voltar</button><button class="btn ${danger ? 'danger' : 'primary'}" data-x="1">${esc(okLabel)}</button></div>`);
    m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { closeModal(); res(b.dataset.x === '1'); });
    m.querySelector('[data-act=closeModal]').onclick = () => { closeModal(); res(false); };
  });
}
function askText(title, label, { value = '', type = 'text', ok = 'Salvar' } = {}) {
  return new Promise(res => {
    const m = modal(title, `<label class="fl">${esc(label)}<input class="in" id="askv" type="${type}" value="${esc(value)}"></label><div class="row end"><button class="btn" data-x="0">Voltar</button><button class="btn primary" data-x="1">${esc(ok)}</button></div>`);
    m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { const v = m.querySelector('#askv').value; closeModal(); res(b.dataset.x === '1' ? v : null); });
    m.querySelector('#askv').onkeydown = e => { if (e.key === 'Enter') { const v = e.target.value; closeModal(); res(v); } };
  });
}
function pickFile(accept = 'image/*,application/pdf') {
  return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => res(i.files[0] || null); i.click(); });
}
const fileExt = f => (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
function checkFile(f, maxMb = 15) { if (!f) return false; if (f.size > maxMb * 1048576) { toast(`Arquivo muito grande (máximo ${maxMb} MB).`, 'bad'); return false; } return true; }
act('openFile', async el => { const w = window.open('', '_blank'); try { const u = await db.signed(el.dataset.path); if (w) w.location = u; else location.href = u; } catch (e) { w?.close(); throw e; } });

/* ---------- status ---------- */
const ST = {
  aguardando_pagamento: ['Aguardando confirmação de pagamento', 'warn'], confirmado: ['Confirmado', 'ok'], em_atendimento: ['Em andamento', 'accent'],
  finalizada: ['Sessão finalizada', 'gray'], cancelado: ['Cancelada', 'bad'], faltou: ['Faltou', 'bad'],
};
const stPill = a => html`<span class="pill ${ST[a.status]?.[1] || ''}">${ST[a.status]?.[0] || a.status}</span>`;
const depositOf = a => a.pay_mode === 'integral' ? Number(a.fee) : a.pay_mode === 'metade' ? Math.round(Number(a.fee) * 50) / 100 : 0;
const PAYMODE = { nenhum: 'Sem pagamento antecipado', integral: 'Pagamento integral antecipado', metade: '50% + 50% antecipados' };
function payRules(c, fee) {
  if (!fee || c.pay_mode === 'nenhum') return [];
  const r = [];
  if (c.pay_mode === 'integral') r.push(`Pagamento de ${BRL(fee)} até ${c.first_due_hours} h antes da sessão, com o comprovante anexado na sua área.`);
  else { r.push(`50% (${BRL(fee / 2)}) até ${c.first_due_hours} h antes da sessão, com o comprovante anexado na sua área.`); r.push(`Os outros 50% (${BRL(fee / 2)}) até ${c.second_due_min} min antes, também com comprovante.`); }
  if (c.auto_cancel) r.push(`Sem os comprovantes, a sessão é cancelada automaticamente ${c.auto_cancel_min} min antes do horário.`);
  return r;
}
const KIND = { declaracao: 'Declaração', atestado: 'Atestado psicológico', relatorio: 'Relatório psicológico', relatorio_multi: 'Relatório multiprofissional', laudo: 'Laudo psicológico', parecer: 'Parecer psicológico', encaminhamento: 'Encaminhamento', contrato: 'Contrato', documento: 'Outro documento', arquivo_paciente: 'Arquivo do paciente' };
const MOODS = [['Muito difícil', '#6B5B95'], ['Difícil', '#8E7CC3'], ['Mais ou menos', '#8FA3D1'], ['Bem', '#5B7FC7'], ['Muito bem', '#2F6FB5']];
/* rostinhos desenhados: a curva da boca vai de triste a alegre */
const face = m => raw(`<svg class="face" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="${MOODS[m - 1][1]}"/><circle cx="14" cy="16.5" r="2.1" fill="#fff"/><circle cx="26" cy="16.5" r="2.1" fill="#fff"/><path d="M12.5 ${[28, 27, 26, 25, 24.5][m - 1]}Q20 ${[20.5, 23.5, 26, 29.5, 33][m - 1]} 27.5 ${[28, 27, 26, 25, 24.5][m - 1]}" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>`);
const pname = p => p ? (p.social_name || p.name) : 'Paciente';
const ageOf = b => b ? Math.floor((Date.now() - parseYmd(b)) / 31557600000) : null;
const isMinor = b => { if (!b) return false; const d = parseYmd(b); d.setFullYear(d.getFullYear() + 18); return d > new Date(); };
const contractOf = c => String(c.contract ?? c.contract_text ?? '').replaceAll('{{psicologo}}', c.doctor_name || '').replaceAll('{{crp}}', c.council || '');
const helpCard = () => html`<div class="card help"><div class="row"><span class="fi2">${icon('heart')}</span><div class="grow"><b>Precisa de ajuda agora?</b><div class="small">Este site não é um serviço de emergência. Se estiver em sofrimento intenso ou em risco, fale com alguém agora:</div></div></div>
  <div class="row"><a class="btn sm primary" href="tel:188">${icon('phone')} CVV 188</a><a class="btn sm" href="tel:192">${icon('phone')} SAMU 192</a></div><div class="tiny muted">O CVV atende 24 horas, todos os dias, de graça e com sigilo. Também tem chat em <a href="https://cvv.org.br" target="_blank" rel="noopener">cvv.org.br</a>.</div></div>`;
/* campos extras do cadastro do paciente: urgência, cidade e responsável legal */
const extraFields = (p = {}) => html`<label class="fl span2">Nome social (opcional)<input class="in" name="social_name" value="${p.social_name || ''}"></label>
  <label class="fl">Contato de emergência<input class="in" name="emergency_name" required placeholder="Nome e parentesco" value="${p.emergency_name || ''}"></label>
  <label class="fl">Telefone do contato<input class="in" name="emergency_phone" required inputmode="tel" value="${fPhone(p.emergency_phone || '')}"></label>
  <label class="fl span2">De qual cidade você vai fazer as sessões?<input class="in" name="session_city" required placeholder="Cidade e estado" value="${p.session_city || ''}"></label>
  <fieldset class="guardian span2 ${isMinor(p.birth_date) ? '' : 'hidden'}"><legend>Responsável legal (paciente menor de 18 anos)</legend><div class="grid g2 collapse">
    <label class="fl span2">Nome completo do responsável<input class="in" name="guardian_name" value="${p.guardian_name || ''}"></label>
    <label class="fl">CPF do responsável<input class="in" name="guardian_cpf" inputmode="numeric" value="${fCPF(p.guardian_cpf || '')}"></label>
    <label class="fl">Telefone do responsável<input class="in" name="guardian_phone" inputmode="tel" value="${fPhone(p.guardian_phone || '')}"></label></div>
    <p class="tiny muted">O cadastro e o aceite do contrato precisam ser feitos pelo responsável.</p></fieldset>`;
document.addEventListener('input', e => { if (!['birth', 'birth_date'].includes(e.target.name)) return; const g = e.target.form?.querySelector('.guardian'); if (g) g.classList.toggle('hidden', !isMinor(e.target.value)); });
function extraOf(d) {
  const minor = isMinor(d.birth || d.birth_date);
  if (minor && (!String(d.guardian_name || '').trim().includes(' ') || !cpfValid(d.guardian_cpf) || onlyDigits(d.guardian_phone).length < 10)) throw new Error('Paciente menor de 18 anos: preencha nome completo, CPF e telefone do responsável legal.');
  return { social_name: d.social_name || '', emergency_name: d.emergency_name || '', emergency_phone: onlyDigits(d.emergency_phone), session_city: d.session_city || '', guardian_name: minor ? d.guardian_name : '', guardian_cpf: minor ? onlyDigits(d.guardian_cpf) : '', guardian_phone: minor ? onlyDigits(d.guardian_phone) : '' };
}
