/* ===== ConsultaOn offline: cópia local (IndexedDB) + fila de envio que sincroniza sozinha =====
   Mesmo esquema do PEPMH.
   Leituras: tenta o servidor e guarda o resultado; sem internet, responde com a cópia do aparelho.
   Gravações: sem internet, gravam no aparelho e entram na fila; quando a conexão volta, a fila é
   enviada na ordem em que foi feita (inclusive arquivos anexados). Os ids são gerados no aparelho,
   então registros ligados (paciente novo + consulta dele) continuam ligados depois de sincronizar.
   Precisam de internet: videochamada, cadastro/login, agendamento pela página pública e envio de link. */
'use strict';
const NET_MSG = 'Sem conexão com a internet.';
const OFF_RPC_READ = new Set(['public_clinic', 'public_slots']);
/* chave de cada tabela (as que não têm coluna id) */
const OFF_KEY = { consult_notes: r => r.appointment_id, feedback: r => r.appointment_id, clinic_members: r => r.clinic_id + ':' + r.user_id, platform_admins: r => r.email };
const rowKey = (t, r) => r == null ? null : (OFF_KEY[t] ? OFF_KEY[t](r) : r.id) ?? null;
const isNetErr = e => !!e && (e.net || e.name === 'TypeError' || e.name === 'AbortError' || [0, 502, 503, 504].includes(e.status));

/* ---------- banco local ---------- */
const IDB = {
  _db: null, _name: '',
  uid() { try { const a = AUTH.get(); return a?.access_token ? JSON.parse(atob(a.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub : 'anon'; } catch { return 'anon'; } },
  open() {
    const name = 'consultaon_off_' + this.uid();
    if (this._db && this._name === name) return Promise.resolve(this._db);
    return new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('rows', { keyPath: 'k' }).createIndex('t', 't');
        d.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
        d.createObjectStore('failed', { keyPath: 'seq' });
        d.createObjectStore('kv', { keyPath: 'k' });
      };
      r.onsuccess = () => { this._db = r.result; this._name = name; res(r.result); };
      r.onerror = () => rej(r.error);
    });
  },
  async tx(stores, mode, fn) {
    const d = await this.open();
    return new Promise((res, rej) => {
      const t = d.transaction(stores, mode); let out;
      Promise.resolve(fn(...[].concat(stores).map(s => t.objectStore(s)))).then(v => (out = v));
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
  req: r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }),
};

/* ---------- filtros iguais aos do servidor, aplicados nas linhas guardadas ---------- */
const isDateStr = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v);
function offCmp(a, b) {
  if (a == null || b == null) return a == b ? 0 : a == null ? -1 : 1;
  if (isDateStr(a) && isDateStr(b)) { const x = Date.parse(a), y = Date.parse(b); if (!isNaN(x) && !isNaN(y)) return x - y; }
  if (typeof a === 'number' || (!isNaN(+a) && !isNaN(+b) && String(a).trim() !== '' && String(b).trim() !== '')) return +a - +b;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}
const asVal = v => v === 'true' ? true : v === 'false' ? false : v;
const ilike = (val, pat) => new RegExp('^' + String(pat).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[*%]/g, '.*') + '$', 'i').test(String(val ?? ''));
function offMatch(r, q = {}) {
  for (const [k, v] of Object.entries(q.eq || {})) { const x = r[k]; if (typeof x === 'boolean' ? x !== asVal(v) : offCmp(x, v) !== 0) return false; }
  for (const [k, v] of Object.entries(q.neq || {})) if (offCmp(r[k], v) === 0) return false;
  for (const [k, v] of Object.entries(q.gte || {})) if (r[k] == null || offCmp(r[k], v) < 0) return false;
  for (const [k, v] of Object.entries(q.gt || {})) if (r[k] == null || offCmp(r[k], v) <= 0) return false;
  for (const [k, v] of Object.entries(q.lte || {})) if (r[k] == null || offCmp(r[k], v) > 0) return false;
  for (const [k, v] of Object.entries(q.lt || {})) if (r[k] == null || offCmp(r[k], v) >= 0) return false;
  for (const [k, v] of Object.entries(q.ilike || {})) if (!ilike(r[k], v)) return false;
  for (const [k, v] of Object.entries(q.in || {})) if (!v.map(String).includes(String(r[k]))) return false;
  for (const [k, v] of Object.entries(q.is || {})) { const n = r[k] == null; if (v === 'null' ? !n : v === 'not.null' ? n : false) return false; }
  if (q.or) {
    const parts = q.or.replace(/^\(|\)$/g, '').split(',').map(s => s.match(/^([^.]+)\.(\w+)\.(.*)$/)).filter(Boolean);
    if (parts.length && !parts.some(([, c, op, v]) => op === 'ilike' ? ilike(r[c], v) : op === 'eq' ? offCmp(r[c], v) === 0 : false)) return false;
  }
  return true;
}
function offApply(rows, q = {}) {
  rows = rows.filter(r => offMatch(r, q));
  if (q.order) {
    const parts = q.order.split(',');
    rows.sort((a, b) => { for (const p of parts) { const [c, dir] = p.split('.'); const d = offCmp(a[c], b[c]); if (d) return dir === 'desc' ? -d : d; } return 0; });
  }
  if (q.limit) rows = rows.slice(0, q.limit);
  return JSON.parse(JSON.stringify(rows));
}
const filtersOf = q => ({ ...q.eq, ...q.neq, ...q.gte, ...q.lte, ...q.lt, ...q.gt, ...q.ilike, ...q.in, ...q.is });

/* ---------- cópia local ---------- */
const Cache = {
  all: t => IDB.tx('rows', 'readonly', s => IDB.req(s.index('t').getAll(t))),
  async putRows(t, rows, q = {}) {
    if (!Array.isArray(rows) || rows.some(r => rowKey(t, r) == null)) return;
    const keys = new Set(rows.map(r => String(rowKey(t, r))));
    const reconcile = !q.limit && !q.or && q.select === undefined;
    return IDB.tx('rows', 'readwrite', async s => {
      const old = await IDB.req(s.index('t').getAll(t));
      const byK = new Map(old.map(o => [o.id, o]));
      rows.forEach(r => { const id = String(rowKey(t, r)), o = byK.get(id); s.put({ k: t + '|' + id, t, id, row: { ...(o?.row || {}), ...r }, pending: !!o?.pending }); });
      if (reconcile) old.forEach(o => { if (!o.pending && !keys.has(o.id) && offMatch(o.row, q)) s.delete(o.k); });
    }).catch(() => { });
  },
  async query(t, q = {}) { return offApply((await Cache.all(t)).map(o => o.row), q); },
  async local(t, rows) { await IDB.tx('rows', 'readwrite', s => rows.forEach(r => { const id = String(rowKey(t, r)); s.put({ k: t + '|' + id, t, id, row: r, pending: true }); })); },
  async patch(t, eq, patch) {
    let last;
    await IDB.tx('rows', 'readwrite', async s => (await IDB.req(s.index('t').getAll(t))).forEach(o => { if (offMatch(o.row, { eq })) { o.row = { ...o.row, ...patch }; o.pending = true; s.put(o); last = o.row; } }));
    return last;
  },
  drop: (t, eq) => IDB.tx('rows', 'readwrite', async s => (await IDB.req(s.index('t').getAll(t))).forEach(o => { if (offMatch(o.row, { eq })) s.delete(o.k); })).catch(() => { }),
};

/* ---------- fila de envio ---------- */
const Remote = { list: db.list, insert: db.insert, upsert: db.upsert, update: db.update, remove: db.remove, rpc: db.rpc, upload: db.upload };
const Sync = {
  busy: null, pending: 0, failed: 0, offline: !navigator.onLine, lastFail: 0, lastOk: LS.get('co_last_sync'),
  setOffline(v = true) { if (v) this.lastFail = Date.now(); if (this.offline !== v) { this.offline = v; netPill(); } },
  async count() { [this.pending, this.failed] = await IDB.tx(['outbox', 'failed'], 'readonly', (a, b) => Promise.all([IDB.req(a.count()), IDB.req(b.count())])).catch(() => [0, 0]); netPill(); return this.pending; },
  async enqueue(item) { await IDB.tx('outbox', 'readwrite', s => s.add({ ...item, ts: new Date().toISOString() })); await this.count(); },
  async canNet() {
    if (!navigator.onLine) { this.setOffline(true); return false; }
    if (this.offline && Date.now() - this.lastFail < 20000) return false;
    if (this.pending || this.busy) await this.flush();
    return !this.offline || !this.pending;
  },
  flush() {
    if (this.busy) return this.busy;
    if (!AUTH.get()) return Promise.resolve();
    this.busy = (async () => {
      let sent = 0; netPill('sync');
      try {
        for (;;) {
          const it = (await IDB.tx('outbox', 'readonly', s => IDB.req(s.getAll(null, 1))))[0]; if (!it) break;
          try {
            const out = await Sync.send(it);
            await IDB.tx(['outbox', 'rows'], 'readwrite', (ob, rs) => { ob.delete(it.seq); Sync.applyServer(rs, it, out); });
            sent++;
          } catch (e) {
            if (isNetErr(e) || e.status >= 500 || e.status === 401) { this.setOffline(isNetErr(e)); break; }
            await IDB.tx(['outbox', 'failed'], 'readwrite', (ob, fl) => { ob.delete(it.seq); fl.put({ ...it, error: e.message, failed_at: new Date().toISOString() }); });
          }
        }
        if (sent && !(await IDB.tx('outbox', 'readonly', s => IDB.req(s.count())))) { this.setOffline(false); this.lastOk = new Date().toISOString(); LS.set('co_last_sync', this.lastOk); }
      } finally {
        this.busy = null; await this.count();
        if (sent) { toast(`${sent} ${sent > 1 ? 'itens salvos' : 'item salvo'} sem internet ${sent > 1 ? 'foram enviados' : 'foi enviado'} ao servidor.`, 'ok'); if (!document.getElementById('modal')) router(); }
      }
    })();
    return this.busy;
  },
  async send(it) {
    if (it.op === 'insert') { try { return await Remote.insert(it.t, it.row); } catch (e) { if (/duplicate|already exists|23505/i.test(e.message)) return null; throw e; } }
    if (it.op === 'upsert') return Remote.upsert(it.t, it.row, it.onConflict);
    if (it.op === 'update') return Remote.update(it.t, it.eq, it.patch);
    if (it.op === 'remove') return Remote.remove(it.t, it.eq);
    if (it.op === 'upload') { await Remote.upload(it.bucket, it.path, new File([it.blob], it.name || 'arquivo', { type: it.type || it.blob.type })); return null; }
  },
  applyServer(rs, it, out) {
    if (it.op === 'remove' || it.op === 'upload') return;
    const rows = out == null ? (it.op === 'insert' ? [].concat(it.row) : []) : [].concat(out);
    rows.forEach(r => { const id = rowKey(it.t, r); if (id != null) rs.put({ k: it.t + '|' + id, t: it.t, id: String(id), row: r, pending: false }); });
  },
};
let offToastT = 0;
function offSaved() { if (Date.now() - offToastT > 8000) { offToastT = Date.now(); toast('Sem internet: salvo neste aparelho. Vai para o servidor sozinho quando a conexão voltar.', 'ok'); } }
const needNet = what => { const e = new Error(`${NET_MSG} ${what || 'Esta ação'} precisa de internet. O resto do sistema continua funcionando.`); e.net = true; return e; };

/* ---------- troca o acesso a dados do sistema: servidor quando há internet, aparelho quando não ---------- */
Object.assign(db, {
  async list(t, q = {}) {
    if (await Sync.canNet()) {
      try { const rows = await Remote.list(t, q); Sync.setOffline(false); Cache.putRows(t, rows, q); return rows; }
      catch (e) { if (!isNetErr(e)) throw e; Sync.setOffline(true); }
    }
    return Cache.query(t, q);
  },
  async insert(t, row) {
    const many = Array.isArray(row);
    const rows = (many ? row : [row]).map(r => (OFF_KEY[t] || r.id != null ? { ...r } : { id: uid(), ...r }));
    const body = many ? rows : rows[0];
    if (await Sync.canNet() && !Sync.pending) {
      try { const out = await Remote.insert(t, body); Cache.putRows(t, [].concat(out)); return out; }
      catch (e) { if (!isNetErr(e)) throw e; Sync.setOffline(true); }
    }
    const now = new Date().toISOString();
    const local = rows.map(r => ({ created_at: now, ...r }));
    await Cache.local(t, local); await Sync.enqueue({ op: 'insert', t, row: body }); offSaved();
    return JSON.parse(JSON.stringify(many ? local : local[0]));
  },
  async upsert(t, row, onConflict) {
    if (await Sync.canNet() && !Sync.pending) {
      try { const out = await Remote.upsert(t, row, onConflict); Cache.putRows(t, [].concat(out || [])); return out; }
      catch (e) { if (!isNetErr(e)) throw e; Sync.setOffline(true); }
    }
    await Cache.local(t, [row]); await Sync.enqueue({ op: 'upsert', t, row, onConflict }); offSaved();
    return { ...row };
  },
  async update(t, eq, patch) {
    if (await Sync.canNet() && !Sync.pending) {
      try { const r = await Remote.update(t, eq, patch); if (r) Cache.putRows(t, [r]); return r; }
      catch (e) { if (!isNetErr(e)) throw e; Sync.setOffline(true); }
    }
    const last = await Cache.patch(t, eq, patch); await Sync.enqueue({ op: 'update', t, eq, patch }); offSaved();
    return last && JSON.parse(JSON.stringify(last));
  },
  async remove(t, eq) {
    if (await Sync.canNet() && !Sync.pending) {
      try { const r = await Remote.remove(t, eq); Cache.drop(t, eq); return r; }
      catch (e) { if (!isNetErr(e)) throw e; Sync.setOffline(true); }
    }
    await Cache.drop(t, eq); await Sync.enqueue({ op: 'remove', t, eq }); offSaved();
    return null;
  },
  async upload(bucket, path, file) {
    if (await Sync.canNet() && !Sync.pending) {
      try { return await Remote.upload(bucket, path, file); }
      catch (e) { if (!isNetErr(e)) throw e; Sync.setOffline(true); }
    }
    await Sync.enqueue({ op: 'upload', bucket, path, blob: file, name: file.name, type: file.type });
    return path;
  },
  async rpc(fn, args = {}) {
    const k = 'rpc|' + fn + '|' + JSON.stringify(args);
    if (navigator.onLine) {
      try { const r = await Remote.rpc(fn, args); Sync.setOffline(false); if (OFF_RPC_READ.has(fn)) IDB.tx('kv', 'readwrite', s => s.put({ k, v: r })).catch(() => { }); return r; }
      catch (e) { if (!isNetErr(e)) throw e; Sync.setOffline(true); }
    } else Sync.setOffline(true);
    if (OFF_RPC_READ.has(fn)) { const hit = await IDB.tx('kv', 'readonly', s => IDB.req(s.get(k))).catch(() => null); if (hit) return hit.v; }
    throw needNet();
  },
});
/* arquivo anexado sem internet: abre a cópia guardada no aparelho */
const _signed = db.signed;
db.signed = async (path, sec) => {
  try { return await _signed(path, sec); }
  catch (e) {
    if (!isNetErr(e)) throw e;
    const q = await IDB.tx('outbox', 'readonly', s => IDB.req(s.getAll())).catch(() => []);
    const it = q.find(x => x.op === 'upload' && x.path === path);
    if (it) return URL.createObjectURL(it.blob);
    throw needNet('Abrir este arquivo');
  }
};

/* ---------- ao entrar: deixa no aparelho os dados do dia a dia (para funcionar sem internet) ---------- */
async function offWarm() {
  if (!navigator.onLine || !S.user) return;
  const last = LS.get('co_warm_' + S.user.id); if (last && Date.now() - last < 10 * 60000) return;
  try {
    if (isStaff()) {
      const c = S.clinic.id, from = addDays(startOfDay(new Date()), -30).toISOString();
      await Promise.all([
        db.list('patients', { eq: { clinic_id: c }, order: 'name' }),
        db.list('appointments', { eq: { clinic_id: c }, gte: { starts_at: from }, order: 'starts_at' }),
        db.list('consult_types', { eq: { clinic_id: c } }), db.list('availability', { eq: { clinic_id: c } }),
        db.list('blocks', { eq: { clinic_id: c } }), db.list('receipts', { eq: { clinic_id: c } }),
        db.list('documents', { eq: { clinic_id: c } }), db.list('consult_notes', { eq: { clinic_id: c } }),
        db.list('feedback', { eq: { clinic_id: c } }), db.list('notifications', { eq: { clinic_id: c }, order: 'created_at.desc', limit: 30 }),
      ]);
    }
    LS.set('co_warm_' + S.user.id, Date.now());
  } catch { }
}

/* ---------- indicador no topo ---------- */
function netPill(state) {
  const el = document.getElementById('netpill'); if (!el) return;
  const n = Sync.pending, f = Sync.failed;
  let cls = '', txt = '';
  if (state === 'sync' || Sync.busy) { cls = 'sync'; txt = n ? `Enviando ${n}…` : 'Sincronizando…'; }
  else if (Sync.offline) { cls = 'off'; txt = n ? `Sem internet · ${n} na fila` : 'Sem internet'; }
  else if (n) { cls = 'sync'; txt = `${n} na fila`; }
  if (f) { cls = 'bad'; txt = `${f} com erro`; }
  el.className = 'netpill ' + cls; el.hidden = !txt; el.textContent = txt;
}
act('netInfo', async () => {
  const [q, fl] = await IDB.tx(['outbox', 'failed'], 'readonly', (a, b) => Promise.all([IDB.req(a.getAll()), IDB.req(b.getAll())]));
  const TB = { patients: 'Paciente', appointments: 'Consulta', receipts: 'Comprovante', documents: 'Documento', consult_notes: 'Anotação', consult_types: 'Tipo de consulta', availability: 'Horário', blocks: 'Bloqueio', clinics: 'Dados do consultório', notifications: 'Aviso' };
  const OP = { insert: 'novo', upsert: 'salvo', update: 'alteração', remove: 'exclusão', upload: 'arquivo' };
  const line = (it, err) => html`<li><b>${it.op === 'upload' ? 'Arquivo' : TB[it.t] || it.t}</b> · ${OP[it.op]}${it.row?.name ? ' · ' + it.row.name : ''} <span class="tiny muted">${fDT(it.ts)}</span>${err ? html`<div class="tiny" style="color:var(--bad)">${err}</div>` : ''}</li>`;
  modal('Sincronização', String(html`
    <p class="small muted">${Sync.offline ? 'Você está sem internet. Pode continuar usando o sistema: o que for salvo fica neste aparelho e vai sozinho para o servidor quando a conexão voltar.' : 'Conectado.'}${Sync.lastOk ? html`<br>Última sincronização completa: ${fDT(Sync.lastOk)}` : ''}</p>
    ${q.length ? html`<h3 class="small">Aguardando envio (${q.length})</h3><ul class="small">${q.map(it => line(it))}</ul>` : html`<p class="small">Nada aguardando envio.</p>`}
    ${fl.length ? html`<h3 class="small" style="color:var(--bad)">Recusados pelo servidor (${fl.length})</h3><ul class="small">${fl.map(it => line(it, it.error))}</ul>` : ''}
    <div class="row end">${fl.length ? html`<button class="btn" data-act="netDiscard">Descartar recusados</button><button class="btn" data-act="netRetry">Tentar de novo</button>` : ''}<button class="btn primary" data-act="netSyncNow">Sincronizar agora</button></div>`));
});
act('netSyncNow', async () => { closeModal(); if (!navigator.onLine) return toast(NET_MSG + ' A fila vai sozinha quando a conexão voltar.', 'bad'); Sync.lastFail = 0; Sync.offline = false; await Sync.flush(); if (!Sync.pending && !Sync.failed) toast('Tudo sincronizado.', 'ok'); });
act('netRetry', async () => { await IDB.tx(['failed', 'outbox'], 'readwrite', async (fl, ob) => (await IDB.req(fl.getAll())).forEach(it => { fl.delete(it.seq); const { seq, error, failed_at, ...rest } = it; ob.add(rest); })); await Sync.count(); ACTS.netSyncNow(); });
act('netDiscard', async () => { if (!(await confirmBox('Descartar os itens recusados pelo servidor? Eles não serão enviados.', 'Descartar', true))) return; await IDB.tx('failed', 'readwrite', s => s.clear()); await Sync.count(); toast('Descartados.'); });

async function offProbe() { try { await fetch(CFG.url + '/auth/v1/health', { headers: { apikey: CFG.key }, cache: 'no-store' }); return true; } catch { return false; } }
window.addEventListener('online', async () => { Sync.lastFail = 0; if (Sync.pending) { Sync.offline = false; Sync.flush(); } else Sync.setOffline(!(await offProbe())); });
window.addEventListener('offline', () => Sync.setOffline(true));
setInterval(async () => {
  if (document.hidden || !navigator.onLine || !AUTH.get()) return;
  if (Sync.pending) { Sync.lastFail = 0; Sync.offline = false; return Sync.flush(); }
  if (Sync.offline) Sync.setOffline(!(await offProbe()));
}, 30000);
