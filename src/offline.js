/* ===== PsiCuidar offline: cópia local (IndexedDB) + fila de envio que sincroniza sozinha =====
   Mesmo esquema do PEPMH.
   Leituras: tenta o servidor e guarda o resultado; sem internet, responde com a cópia do aparelho.
   Gravações: sem internet, gravam no aparelho e entram na fila; quando a conexão volta, a fila é
   enviada na ordem em que foi feita (inclusive arquivos anexados). Os ids são gerados no aparelho,
   então registros ligados (paciente novo + sessão dele) continuam ligados depois de sincronizar.
   Conflitos: cada alteração feita sem internet guarda o valor que o campo tinha no aparelho. Ao sincronizar,
   se o servidor mudou o mesmo campo nesse meio-tempo (outro aparelho, o paciente, a rotina automática), o
   campo não é sobrescrito: os demais campos vão, e o conflito fica no aviso do topo para escolher qual vale.
   Precisam de internet: videochamada, login, agendamento pela página pública, envio de link e administração.
   Tudo o que fica no aparelho (cópia e fila) é cifrado com uma chave que não sai do navegador; ao sair da conta, é apagado. */
'use strict';
const NET_MSG = 'Sem conexão com a internet.';
const OFF_RPC_READ = new Set(['public_clinic', 'public_slots']);
/* chave de cada tabela (as que não têm coluna id) */
const OFF_KEY = { consult_notes: r => r.appointment_id, patient_records: r => r.patient_id, private_notes: r => r.patient_id, feedback: r => r.appointment_id, clinic_members: r => r.clinic_id + ':' + r.user_id, platform_admins: r => r.email };
const rowKey = (t, r) => r == null ? null : (OFF_KEY[t] ? OFF_KEY[t](r) : r.id) ?? null;
/* coluna-chave usada para conferir conflito num upsert (tabelas de chave composta não são conferidas) */
const KEY_COL = { consult_notes: 'appointment_id', patient_records: 'patient_id', private_notes: 'patient_id', feedback: 'appointment_id' };
const keyEq = (t, r) => { const c = KEY_COL[t] || (OFF_KEY[t] ? null : 'id'); return c && r?.[c] != null ? { [c]: r[c] } : null; };
const NO_CONFLICT = new Set(['created_at', 'updated_at']);
const pick = (o, ks) => Object.fromEntries(ks.filter(k => !NO_CONFLICT.has(k)).map(k => [k, o?.[k] ?? null]));
const isNetErr = e => !!e && (e.net || e.name === 'TypeError' || e.name === 'AbortError' || [0, 502, 503, 504].includes(e.status));

/* ---------- banco local ---------- */
const IDB = {
  _db: null, _name: '',
  uid() { try { const a = AUTH.get(); return a?.access_token ? JSON.parse(atob(a.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub : 'anon'; } catch { return 'anon'; } },
  open() {
    const name = 'psicuidar_off_' + this.uid();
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
/* o servidor devolve as chaves de um objeto em outra ordem: compara sempre ordenado */
const canon = v => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v ?? null;
const sameVal = (a, b) => (a && typeof a === 'object') || (b && typeof b === 'object') ? JSON.stringify(canon(a)) === JSON.stringify(canon(b)) : offCmp(a ?? null, b ?? null) === 0;
const filtersOf = q => ({ ...q.eq, ...q.neq, ...q.gte, ...q.lte, ...q.lt, ...q.gt, ...q.ilike, ...q.in, ...q.is });

/* ---------- cifra: a chave nasce no aparelho, não pode ser exportada e some junto com a cópia ---------- */
const Vault = {
  _k: null, _n: '',
  async key() {
    await IDB.open(); if (this._k && this._n === IDB._name) return this._k;
    let r = await IDB.tx('kv', 'readonly', s => IDB.req(s.get('chave')));
    if (!r) {
      const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      r = await IDB.tx('kv', 'readwrite', async s => { const e = await IDB.req(s.get('chave')); if (e) return e; const n = { k: 'chave', v: k }; s.put(n); return n; });
    }
    this._n = IDB._name; return this._k = r.v;
  },
  async sealB(bytes) { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, c: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await this.key(), bytes) }; },
  async openB(x) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: x.iv }, await this.key(), x.c); },
  seal(o) { return this.sealB(new TextEncoder().encode(JSON.stringify(o))); },
  async open(x) { return JSON.parse(new TextDecoder().decode(await this.openB(x))); },
};
/* ler-alterar-gravar um de cada vez, inclusive entre abas (a cifra não cabe dentro de uma transação do navegador) */
let LOCKP = Promise.resolve();
const lock = fn => { const p = LOCKP.then(() => navigator.locks ? navigator.locks.request('psi_copia_' + IDB.uid(), fn) : fn()); LOCKP = p.catch(() => { }); return p; };

/* ---------- cópia local ---------- */
const Cache = {
  async _all(t) { const l = await IDB.tx('rows', 'readonly', s => IDB.req(s.index('t').getAll(t))); return (await Promise.all(l.map(async o => { try { return { ...o, row: o.x ? await Vault.open(o.x) : o.row }; } catch { return null; } }))).filter(Boolean); },
  async _put(puts, dels = [], extra = null) {
    const recs = await Promise.all(puts.map(async ({ t, row, pending }) => { const id = String(rowKey(t, row)); return { k: t + '|' + id, t, id, x: await Vault.seal(row), pending: !!pending }; }));
    if (!AUTH.get()) return; // saiu no meio: nada fica gravado
    return IDB.tx(extra ? ['rows', ...extra.stores] : 'rows', 'readwrite', (s, ...o) => { recs.forEach(x => s.put(x)); dels.forEach(k => s.delete(k)); extra?.fn(...o); });
  },
  putRows(t, rows, q = {}) {
    if (!Array.isArray(rows) || rows.some(r => rowKey(t, r) == null)) return Promise.resolve();
    /* lista cheia (1000) pode estar cortada pelo servidor: não serve para apagar o que não veio */
    const keys = new Set(rows.map(r => String(rowKey(t, r)))), reconcile = !q.limit && !q.or && q.select === undefined && rows.length < 1000;
    return lock(async () => {
      if (!AUTH.get()) return; // resposta que chegou depois de sair não fica no aparelho
      const old = await Cache._all(t), byK = new Map(old.map(o => [o.id, o]));
      await Cache._put(rows.map(r => { const o = byK.get(String(rowKey(t, r))); return { t, row: { ...(o?.row || {}), ...r }, pending: o?.pending }; }),
        reconcile ? old.filter(o => !o.pending && !keys.has(o.id) && offMatch(o.row, q)).map(o => o.k) : []);
    }).catch(() => { });
  },
  query: (t, q = {}) => lock(async () => offApply((await Cache._all(t)).map(o => o.row), q)),
  local: (t, rows) => lock(() => Cache._put(rows.map(row => ({ t, row, pending: true })))),
  patch: (t, eq, patch) => lock(async () => { const l = (await Cache._all(t)).filter(o => offMatch(o.row, { eq })).map(o => ({ ...o.row, ...patch })); await Cache._put(l.map(row => ({ t, row, pending: true }))); return l.at(-1); }),
  drop: (t, eq) => lock(async () => Cache._put([], (await Cache._all(t)).filter(o => offMatch(o.row, { eq })).map(o => o.k))).catch(() => { }),
};
/* itens da fila: fora da cifra só o tipo, a tabela e a hora */
const META = ['seq', 'op', 't', 'rk', 'ts', 'conflict'];
async function packItem(it) { const { blob, ...o } = it, m = {}; META.forEach(k => { if (o[k] !== undefined) { m[k] = k === 'conflict' ? true : o[k]; } }); m.x = await Vault.seal(o); if (blob) m.b = await Vault.sealB(await blob.arrayBuffer()); return m; }
async function unpackItem(m) { if (!m?.x) return m; const o = { ...await Vault.open(m.x) }; if (m.seq !== undefined) o.seq = m.seq; if (m.b) o.blob = new Blob([await Vault.openB(m.b)], { type: o.type || '' }); return o; }
const unpackAll = l => Promise.all(l.map(unpackItem));
/* anamnese mudada em dois aparelhos: junta campo a campo; só conflita se o mesmo campo mudou nos dois */
function mergeObj(base, mine, server) {
  base ||= {}; mine ||= {}; server ||= {}; const v = {}, clash = [];
  for (const k of new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(server)])) {
    const b = base[k] ?? null, m = mine[k] ?? null, s = server[k] ?? null, r = sameVal(m, b) ? s : m;
    if (!sameVal(m, b) && !sameVal(s, b) && !sameVal(m, s)) clash.push(k);
    if (r != null) v[k] = r;
  }
  return { v, clash };
}

/* ---------- fila de envio ---------- */
const Remote = { list: db.list, insert: db.insert, upsert: db.upsert, update: db.update, remove: db.remove, rpc: db.rpc, upload: db.upload };
const Sync = {
  busy: null, pending: 0, failed: 0, conflicts: 0, offline: !navigator.onLine, lastFail: 0, lastOk: LS.get('psi_last_sync'),
  setOffline(v = true) { if (v) this.lastFail = Date.now(); if (this.offline !== v) { this.offline = v; netPill(); } },
  async count() {
    const [n, fl] = await IDB.tx(['outbox', 'failed'], 'readonly', (a, b) => Promise.all([IDB.req(a.count()), IDB.req(b.getAll())])).catch(() => [0, []]);
    this.pending = n; this.conflicts = fl.filter(x => x.conflict).length; this.failed = fl.length - this.conflicts;
    netPill(); return this.pending;
  },
  async enqueue(item) {
    await lock(async () => {
      let it = { ...item, ts: new Date().toISOString() }, drop = null;
      /* digitação sem internet: várias gravações do mesmo registro viram uma só, com o valor original guardado para conferir conflito */
      if (it.op === 'upsert' && it.ubase && !this.busy) {
        const same = (await IDB.tx('outbox', 'readonly', s => IDB.req(s.getAll()))).filter(x => x.t === it.t && x.rk === it.rk), last = same.at(-1);
        if (last?.op === 'upsert') { const o = await unpackItem(last); drop = last.seq; it = { ...it, row: { ...o.row, ...it.row }, ubase: { eq: it.ubase.eq, vals: o.ubase?.vals || it.ubase.vals ? { ...(it.ubase.vals || {}), ...(o.ubase?.vals || {}) } : null } }; if (o.ubase && !o.ubase.vals) it.ubase.vals = null; }
      }
      const p = await packItem(it);
      await IDB.tx('outbox', 'readwrite', s => { if (drop != null) s.delete(drop); s.add(p); });
    });
    await this.count();
  },
  async canNet() {
    if (!navigator.onLine) { this.setOffline(true); return false; }
    if (this.offline && Date.now() - this.lastFail < 20000) return false;
    if (this.pending || this.busy) await this.flush();
    return !this.offline || !this.pending;
  },
  flush() {
    if (this.busy) return this.busy;
    if (!AUTH.get()) return Promise.resolve();
    const run = async () => {
      let sent = 0, conf = 0; netPill('sync');
      try {
        for (;;) {
          const raw1 = (await IDB.tx('outbox', 'readonly', s => IDB.req(s.getAll(null, 1))))[0]; if (!raw1) break;
          const it = await unpackItem(raw1);
          try {
            const out = await Sync.send(it);
            await lock(async () => {
              /* se ainda há outra alteração deste registro na fila, a cópia do aparelho é mais nova: não volta atrás */
              const later = raw1.rk != null && (await IDB.tx('outbox', 'readonly', s => IDB.req(s.getAll()))).some(x => x.seq !== it.seq && x.t === it.t && x.rk === raw1.rk);
              await Cache._put(later ? [] : Sync.serverRows(it, out), [], { stores: ['outbox'], fn: ob => ob.delete(it.seq) });
            });
            sent++;
          } catch (e) {
            if (isNetErr(e) || e.status >= 500 || e.status === 401) { this.setOffline(isNetErr(e)); break; }
            if (e.conflict) conf++;
            const f = await packItem({ ...it, ...(e.keep || {}), conflict: e.conflict, error: e.message, failed_at: new Date().toISOString() });
            await IDB.tx(['outbox', 'failed'], 'readwrite', (ob, fl) => { ob.delete(it.seq); fl.put(f); });
          }
        }
        if (sent && !(await IDB.tx('outbox', 'readonly', s => IDB.req(s.count())))) { this.setOffline(false); this.lastOk = new Date().toISOString(); LS.set('psi_last_sync', this.lastOk); }
      } finally {
        this.busy = null; await this.count();
        if (conf) toast(`${conf > 1 ? conf + ' alterações feitas' : 'Uma alteração feita'} sem internet ${conf > 1 ? 'conflitam' : 'conflita'} com mudanças no servidor. Toque no aviso no topo para escolher qual vale.`, 'bad');
        if (sent) { dispatchEvent(new Event('psi-sync')); toast(`${sent} ${sent > 1 ? 'itens salvos' : 'item salvo'} sem internet ${sent > 1 ? 'foram enviados' : 'foi enviado'} ao servidor.`, 'ok'); if (!document.getElementById('modal') && !/^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement?.tagName || '')) router(); }
      }
    };
    /* duas abas abertas: só uma envia a fila */
    this.busy = navigator.locks ? navigator.locks.request('psi_fila_' + IDB.uid(), { ifAvailable: true }, l => l ? run() : (this.busy = null)) : run();
    return this.busy;
  },
  async send(it) {
    if (it.op === 'insert') { try { return await Remote.insert(it.t, it.row); } catch (e) { if (/duplicate|already exists|23505/i.test(e.message)) return null; throw e; } }
    if (it.op === 'upsert' || it.op === 'update') {
      const c = await Sync.checkConflict(it);
      if (c) {
        const bad = new Set(c.fields.map(x => x.f));
        const keep = (o, ks) => Object.fromEntries(Object.entries(o).filter(([f]) => ks(f)));
        /* os campos sem conflito seguem para o servidor; só os conflitantes ficam esperando a escolha */
        if (!c.gone && it.op === 'update') { const p = keep(it.patch, f => !bad.has(f)); if (Object.keys(p).length) await Remote.update(it.t, it.eq, p); }
        if (!c.gone && it.op === 'upsert') { const r = keep(it.row, f => !bad.has(f)); await Remote.upsert(it.t, r, it.onConflict); }
        const e = new Error(c.gone ? 'O registro foi apagado no servidor enquanto você estava sem internet.' : 'Alterado no servidor enquanto você estava sem internet.');
        e.conflict = { fields: c.fields, gone: !!c.gone, at: new Date().toISOString() };
        if (!c.gone && it.op === 'update') e.keep = { patch: keep(it.patch, f => bad.has(f)) };
        if (!c.gone && it.op === 'upsert' && it.ubase) e.keep = { row: keep(it.row, f => bad.has(f) || f === 'clinic_id' || f in it.ubase.eq) };
        throw e;
      }
      return it.op === 'upsert' ? Remote.upsert(it.t, it.row, it.onConflict) : Remote.update(it.t, it.eq, it.patch);
    }
    if (it.op === 'remove') return Remote.remove(it.t, it.eq);
    if (it.op === 'upload') { await Remote.upload(it.bucket, it.path, new File([it.blob], it.name || 'arquivo', { type: it.type || it.blob.type })); return null; }
  },
  /* compara o valor que o campo tinha no aparelho (base) com o que está no servidor agora */
  async checkConflict(it) {
    if (it.force) return null;
    if (it.op === 'update' && it.base?.length) {
      const cur = await Remote.list(it.t, { eq: it.eq });
      if (!cur.length) return { gone: true, fields: [] };
      const fields = [];
      cur.forEach(r => {
        const b = it.base.find(x => x.key === String(rowKey(it.t, r))); if (!b) return;
        Object.entries(b.vals).forEach(([f, v]) => { if (f in it.patch && !sameVal(r[f], v) && !sameVal(r[f], it.patch[f]) && !fields.some(x => x.f === f)) fields.push({ f, mine: it.patch[f], server: r[f] }); });
      });
      return fields.length ? { fields } : null;
    }
    if (it.op === 'upsert' && it.ubase) {
      const r = (await Remote.list(it.t, { eq: it.ubase.eq, limit: 1 }))[0]; if (!r) return null;
      let clash = null;
      if (it.row.anamnesis) { const m = mergeObj(it.ubase.vals?.anamnesis, it.row.anamnesis, r.anamnesis); if (m.clash.length) { const so = o => m.clash.map(k => o?.[k] || '(vazio)').join(' | '); clash = { f: 'anamnesis', mine: so(it.row.anamnesis), server: so(r.anamnesis) }; } it.row = { ...it.row, anamnesis: m.v }; }
      const fields = Object.keys(pick(it.row, Object.keys(it.row))).filter(f => !(f in it.ubase.eq) && f !== 'anamnesis')
        .filter(f => (it.ubase.vals ? !sameVal(r[f], it.ubase.vals[f]) : true) && !sameVal(r[f], it.row[f]))
        .map(f => ({ f, mine: it.row[f], server: r[f] }));
      if (clash) fields.push(clash);
      return fields.length ? { fields } : null;
    }
    return null;
  },
  serverRows(it, out) {
    if (it.op === 'remove' || it.op === 'upload') return [];
    const rows = out == null ? (it.op === 'insert' ? [].concat(it.row) : []) : [].concat(out);
    return rows.filter(r => rowKey(it.t, r) != null).map(row => ({ t: it.t, row, pending: false }));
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
    const ke = keyEq(t, row), prev = ke ? (await Cache.query(t, { eq: ke }).catch(() => []))[0] : null;
    const ubase = ke ? { eq: ke, vals: prev ? pick(prev, Object.keys(row)) : null } : undefined;
    await Cache.local(t, [prev ? { ...prev, ...row } : row]); await Sync.enqueue({ op: 'upsert', t, rk: ke ? String(rowKey(t, row)) : undefined, row, onConflict, ubase }); offSaved();
    return { ...row };
  },
  async update(t, eq, patch) {
    if (await Sync.canNet() && !Sync.pending) {
      try { const r = await Remote.update(t, eq, patch); if (r) Cache.putRows(t, [r]); return r; }
      catch (e) { if (!isNetErr(e)) throw e; Sync.setOffline(true); }
    }
    const base = (await Cache.query(t, { eq }).catch(() => [])).map(r => ({ key: String(rowKey(t, r)), vals: pick(r, Object.keys(patch)) }));
    const last = await Cache.patch(t, eq, patch); await Sync.enqueue({ op: 'update', t, rk: base.length === 1 ? base[0].key : undefined, eq, patch, base }); offSaved();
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
    const q = await unpackAll((await IDB.tx('outbox', 'readonly', s => IDB.req(s.getAll())).catch(() => [])).filter(x => x.op === 'upload'));
    const it = q.find(x => x.op === 'upload' && x.path === path);
    if (it) return URL.createObjectURL(it.blob);
    throw needNet('Abrir este arquivo');
  }
};

/* ---------- ao entrar: deixa no aparelho os dados do dia a dia (para funcionar sem internet) ---------- */
/* conteúdo clínico: o(a) psicólogo(a) pode desligar a cópia neste aparelho (computador compartilhado, por exemplo) */
const CLIN = ['patient_records', 'private_notes', 'psy_documents', 'mood_entries', 'consents', 'consult_notes'];
const clinLocal = () => !LS.get('psi_sem_copia') && !TAB.on();
const warmInfo = () => IDB.tx('kv', 'readonly', s => IDB.req(s.get('copia'))).then(r => r?.v || null).catch(() => null);
let WARM = null;
function offWarm(force) { return WARM ||= (async () => { try { return await offWarmRun(force); } finally { WARM = null; } })(); }
async function offWarmRun(force) {
  if (!navigator.onLine || !S.user) return false;
  const last = await warmInfo(); if (!force && last && Date.now() - last.at < 10 * 60000 && last.clin === clinLocal()) return true;
  try {
    let n = 0;
    if (isStaff()) {
      navigator.storage?.persist?.().catch(() => { });
      const eq = { clinic_id: S.clinic.id }, from = addDays(startOfDay(new Date()), -30).toISOString();
      const get = async (t, q) => { const rows = await Remote.list(t, q); await Cache.putRows(t, rows, q); return rows; };
      n = (await get('patients', { eq, order: 'name' })).length;
      await Promise.all([
        get('appointments', { eq, gte: { starts_at: from }, order: 'starts_at' }), get('appointments', { eq, lt: { starts_at: from }, order: 'starts_at.desc' }),
        ...['consult_types', 'availability', 'blocks', 'receipts', 'documents', 'feedback'].map(t => get(t, { eq })), get('notifications', { eq, order: 'created_at.desc', limit: 30 }),
        ...(clinLocal() && S.member?.role !== 'secretaria' ? [get('patient_records', { eq, order: 'updated_at.desc' }), get('private_notes', { eq, order: 'updated_at.desc' }), get('consult_notes', { eq, order: 'updated_at.desc' }), get('psy_documents', { eq, order: 'updated_at.desc' }), get('mood_entries', { eq, order: 'created_at.desc' }), get('consents', { eq, order: 'accepted_at.desc' })] : []),
      ]);
    }
    await IDB.tx('kv', 'readwrite', s => s.put({ k: 'copia', v: { at: Date.now(), n, clin: clinLocal() } }));
    return true;
  } catch { return false; }
}
/* aviso nas telas clínicas quando não há cópia do registro */
const offNote = r => Sync.offline && !r ? html`<div class="termo warnbox">Sem internet, e este registro não tem cópia neste aparelho. O que você escrever fica guardado aqui e é conferido com o servidor quando a conexão voltar.</div>` : '';
const offCard = () => { after(offFill); return html`<div class="card" id="offCard"><h2>${icon('down')} Uso sem internet</h2><p class="small" id="offSt">Conferindo…</p>
  <label class="chk"><input type="checkbox" data-off="clin" ${clinLocal() ? 'checked' : ''} ${TAB.on() ? 'disabled' : ''}> Guardar também anamnese, prontuário, evoluções e documentos neste aparelho</label>
  <p class="tiny muted">A cópia é cifrada e some quando você sai da conta. Desmarque em computador que outras pessoas usam.</p><button class="btn" data-act="offNow">Atualizar a cópia agora</button></div>`; };
async function offFill() { const e = document.getElementById('offSt'); if (!e) return; const w = await warmInfo(), n = await IDB.tx('rows', 'readonly', s => IDB.req(s.index('t').count('patients'))).catch(() => 0); e.textContent = w ? `Pronto para usar sem internet: ${n} paciente${n === 1 ? '' : 's'}, cópia de ${fDT(w.at)}.` : 'Ainda sem cópia neste aparelho. Ela é feita sozinha quando você entra.'; }
act('offNow', async () => { if (!await offWarm(true)) throw new Error('Não foi possível atualizar agora. Confira a internet.'); await offFill(); toast('Cópia atualizada.', 'ok'); });
document.addEventListener('change', async e => {
  if (e.target.dataset?.off !== 'clin') return;
  if (e.target.checked) { LS.del('psi_sem_copia'); await offWarm(true); }
  else {
    if (Sync.pending) { e.target.checked = true; return toast('Ainda há itens por enviar. Espere a internet voltar e tente de novo.', 'bad'); }
    LS.set('psi_sem_copia', 1); await lock(async () => { for (const t of CLIN) await Cache._put([], (await IDB.tx('rows', 'readonly', s => IDB.req(s.index('t').getAllKeys(t))))); });
    await IDB.tx('kv', 'readwrite', async s => { const w = await IDB.req(s.get('copia')); if (w) { w.v.clin = false; s.put(w); } });
  }
  await offFill(); toast(e.target.checked ? 'Prontuário disponível sem internet.' : 'Cópia clínica apagada deste aparelho.', 'ok');
});

/* ---------- indicador no topo ---------- */
function netPill(state) {
  const el = document.getElementById('netpill'); if (!el) return;
  const n = Sync.pending, f = Sync.failed;
  let cls = '', txt = '';
  if (state === 'sync' || Sync.busy) { cls = 'sync'; txt = n ? `Enviando ${n}…` : 'Sincronizando…'; }
  else if (Sync.offline) { cls = 'off'; txt = n ? `Sem internet · ${n} na fila` : 'Sem internet'; }
  else if (n) { cls = 'sync'; txt = `${n} na fila`; }
  if (f) { cls = 'bad'; txt = `${f} com erro`; }
  if (Sync.conflicts) { cls = 'bad'; txt = `${Sync.conflicts} ${Sync.conflicts > 1 ? 'conflitos' : 'conflito'}`; }
  el.className = 'netpill ' + cls; el.hidden = !txt; el.textContent = txt;
}
act('netInfo', async () => {
  const [q, fl] = await Promise.all((await IDB.tx(['outbox', 'failed'], 'readonly', (a, b) => Promise.all([IDB.req(a.getAll()), IDB.req(b.getAll())]))).map(unpackAll));
  const TB = { patients: 'Paciente', appointments: 'Sessão', receipts: 'Comprovante', documents: 'Documento', consult_notes: 'Evolução', patient_records: 'Prontuário', private_notes: 'Anotação restrita', psy_documents: 'Documento em elaboração', mood_entries: 'Diário', consult_types: 'Tipo de sessão', availability: 'Horário', blocks: 'Bloqueio', clinics: 'Dados do consultório', notifications: 'Aviso' };
  const OP = { insert: 'novo', upsert: 'salvo', update: 'alteração', remove: 'exclusão', upload: 'arquivo' };
  const conf = fl.filter(x => x.conflict), errs = fl.filter(x => !x.conflict);
  const FL = { anamnesis: 'Anamnese', demand: 'Demanda', background: 'História', goals: 'Objetivos', plan: 'Plano', network: 'Rede de cuidado', closure: 'Encerramento', title: 'Título', body: 'Texto', status: 'Status', starts_at: 'Data e hora', ends_at: 'Término', text: 'Anotação', notes: 'Observações', name: 'Nome', phone: 'WhatsApp', email: 'E-mail', cpf: 'CPF', birth_date: 'Nascimento', price: 'Valor', response: 'Resposta', read_at: 'Lido em' };
  const val = (v, f, t) => t === 'appointments' && f === 'status' && ST[v] ? ST[v][0] : v == null || v === '' ? '(vazio)' : isDateStr(v) && v.length > 10 ? fDT(v) : typeof v === 'object' ? JSON.stringify(v) : String(v).length > 140 ? String(v).slice(0, 140) + '…' : String(v);
  const cline = it => html`<li><b>${TB[it.t] || it.t}</b>${it.row?.name ? ' · ' + it.row.name : ''} <span class="tiny muted">· alterado em ${fDT(it.ts)}</span>
      <div class="tiny" style="color:var(--bad)">${it.error}</div>
      ${it.conflict.fields.length ? html`<table class="tiny" style="width:100%;margin:6px 0;border-collapse:collapse"><tr><th align="left">Campo</th><th align="left">Neste aparelho</th><th align="left">No servidor</th></tr>
        ${it.conflict.fields.map(x => html`<tr><td>${FL[x.f] || x.f}</td><td>${val(x.mine, x.f, it.t)}</td><td>${val(x.server, x.f, it.t)}</td></tr>`)}</table>` : ''}
      <div class="row end"><button class="btn sm" data-act="netKeepServer" data-seq="${it.seq}">Manter o do servidor</button><button class="btn sm primary" data-act="netKeepMine" data-seq="${it.seq}">${it.conflict.gone ? 'Descartar' : 'Manter o deste aparelho'}</button></div></li>`;
  const line = (it, err) => html`<li><b>${it.op === 'upload' ? 'Arquivo' : TB[it.t] || it.t}</b> · ${OP[it.op]}${it.row?.name ? ' · ' + it.row.name : ''} <span class="tiny muted">${fDT(it.ts)}</span>${err ? html`<div class="tiny" style="color:var(--bad)">${err}</div>` : ''}</li>`;
  modal('Sincronização', String(html`
    <p class="small muted">${Sync.offline ? 'Você está sem internet. Pode continuar usando o sistema: o que for salvo fica neste aparelho e vai sozinho para o servidor quando a conexão voltar.' : 'Conectado.'}${Sync.lastOk ? html`<br>Última sincronização completa: ${fDT(Sync.lastOk)}` : ''}</p>
    ${q.length ? html`<h3 class="small">Aguardando envio (${q.length})</h3><ul class="small">${q.map(it => line(it))}</ul>` : html`<p class="small">Nada aguardando envio.</p>`}
    ${conf.length ? html`<h3 class="small" style="color:var(--bad)">Conflitos (${conf.length})</h3><p class="tiny muted">Estes campos foram mudados no servidor enquanto você estava sem internet. Os outros campos já foram enviados; escolha qual valor vale para cada um.</p><ul class="small">${conf.map(cline)}</ul>` : ''}
    ${errs.length ? html`<h3 class="small" style="color:var(--bad)">Recusados pelo servidor (${errs.length})</h3><ul class="small">${errs.map(it => line(it, it.error))}</ul>` : ''}
    <div class="row end">${errs.length ? html`<button class="btn" data-act="netDiscard">Descartar recusados</button><button class="btn" data-act="netRetry">Tentar de novo</button>` : ''}<button class="btn primary" data-act="netSyncNow">Sincronizar agora</button></div>`));
});
act('netSyncNow', async () => { closeModal(); if (!navigator.onLine) return toast(NET_MSG + ' A fila vai sozinha quando a conexão voltar.', 'bad'); Sync.lastFail = 0; Sync.offline = false; await Sync.flush(); if (!Sync.pending && !Sync.failed) toast('Tudo sincronizado.', 'ok'); });
act('netRetry', async () => { await IDB.tx(['failed', 'outbox'], 'readwrite', async (fl, ob) => (await IDB.req(fl.getAll())).filter(it => !it.conflict).forEach(it => { fl.delete(it.seq); const { seq, ...rest } = it; ob.add(rest); })); await Sync.count(); ACTS.netSyncNow(); });
act('netDiscard', async () => { if (!(await confirmBox('Descartar os itens recusados pelo servidor? Eles não serão enviados.', 'Descartar', true))) return; await IDB.tx('failed', 'readwrite', async s => (await IDB.req(s.getAll())).filter(it => !it.conflict).forEach(it => s.delete(it.seq))); await Sync.count(); toast('Descartados.'); });
/* conflito: "manter o deste aparelho" reenvia forçando; "manter o do servidor" descarta e recarrega a cópia local */
const conflictItem = async el => unpackItem(await IDB.tx('failed', 'readonly', s => IDB.req(s.get(Number(el.dataset.seq)))));
act('netKeepMine', async el => {
  const it = await conflictItem(el); if (!it) return closeModal();
  if (it.conflict.gone) return ACTS.netKeepServer(el);
  const { seq, error, failed_at, conflict, ...rest } = it;
  const p = await packItem({ ...rest, force: true });
  await IDB.tx(['failed', 'outbox'], 'readwrite', (fl, ob) => { fl.delete(seq); ob.add(p); });
  await Sync.count(); closeModal(); if (navigator.onLine) { Sync.lastFail = 0; Sync.offline = false; await Sync.flush(); }
});
act('netKeepServer', async el => {
  const it = await conflictItem(el); if (!it) return closeModal();
  const eq = it.op === 'update' ? it.eq : it.ubase?.eq;
  if (eq && !it.conflict.gone) {
    if (!navigator.onLine) return toast(NET_MSG + ' Precisa de internet para buscar o valor do servidor.', 'bad');
    const rows = await Remote.list(it.t, { eq });
    await lock(() => Cache._put(rows.map(row => ({ t: it.t, row, pending: false }))));
  } else if (eq) await Cache.drop(it.t, eq);
  await IDB.tx('failed', 'readwrite', s => s.delete(it.seq)); await Sync.count();
  closeModal(); toast('Mantido o valor do servidor.', 'ok'); router();
});

async function offProbe() { try { await fetch(CFG.url + '/auth/v1/health', { headers: { apikey: CFG.key }, cache: 'no-store' }); return true; } catch { return false; } }
window.addEventListener('online', async () => { Sync.lastFail = 0; if (Sync.pending) { Sync.offline = false; Sync.flush(); } else Sync.setOffline(!(await offProbe())); });
window.addEventListener('offline', () => Sync.setOffline(true));
setInterval(async () => {
  if (document.hidden || !navigator.onLine || !AUTH.get()) return;
  if (Sync.pending) { Sync.lastFail = 0; Sync.offline = false; return Sync.flush(); }
  if (Sync.offline) Sync.setOffline(!(await offProbe()));
}, 30000);

/* ---------- o que só existe com internet: identidade do sistema, compartilhamentos e, se a cópia clínica estiver desligada, o prontuário ---------- */
const ONLINE_ONLY = t => t === 'platform_settings' || t === 'patient_shares' || (CLIN.includes(t) && !clinLocal());
for (const m of ['list', 'insert', 'upsert', 'update', 'remove']) { const off = db[m]; db[m] = (t, ...a) => ONLINE_ONLY(t) ? Remote[m](t, ...a) : off(t, ...a); }
