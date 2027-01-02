import json, pathlib, hashlib, base64
root = pathlib.Path(__file__).resolve().parent.parent
src = root / 'src'
FILES = ['core.js', 'offline.js', 'shell.js', 'pages-login.js', 'pages-public.js', 'pages-patient.js', 'pages-staff.js', 'pages-paciente-form.js', 'pages-clinico.js', 'pages-share.js', 'pages-config.js', 'pages-auditoria.js', 'pages-room.js', 'pages-test.js']
html = (src / 'index.html').read_text()
css = (src / 'styles.css').read_text()
js = '\n'.join((src / f).read_text() for f in FILES)
out = html.replace('/*CSS*/', css).replace('/*JS*/', js.replace('</script', '<\\/script'))
dist = root / 'dist'; dist.mkdir(exist_ok=True)
(dist / 'index.html').write_text(out)
icons = src / 'icons'
svg = {'icon.svg': (icons / 'icon.svg').read_text(), 'logo.svg': (root / 'brand' / 'logo.svg').read_text()}
fonts = {f.name: base64.b64encode(f.read_bytes()).decode() for f in sorted((src / 'fonts').glob('*.woff2'))}
pngs = {f.name: base64.b64encode(f.read_bytes()).decode() for f in sorted(icons.glob('*.png'))}
sw = (src / 'sw.js').read_text().replace('__VER__', hashlib.sha1(out.encode()).hexdigest()[:10])
# páginas legais públicas (/privacidade, /termos): exigidas pelo Google para publicar o app OAuth
LEGAL_TPL = '''<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} · %%NOME%%</title><link rel="icon" href="/icon.svg">
<style>body{{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#141a33;background:#f6f7fc;line-height:1.6}}header{{background:#2F3F8F;color:#fff;padding:14px 20px}}header a{{color:#fff;text-decoration:none;font-weight:700}}main{{max-width:780px;margin:24px auto;background:#fff;border:1px solid #e2e9ef;border-radius:14px;padding:24px 28px}}h1{{color:#2F3F8F;margin-top:0}}h2{{font-size:1.1rem;margin-top:28px}}.upd{{color:#5b6680;font-size:.9rem}}a{{color:#2F3F8F}}code{{background:#eef4f8;padding:1px 5px;border-radius:5px}}footer{{text-align:center;color:#7b879c;font-size:.85rem;padding:20px}}@media(max-width:600px){{main{{margin:0;border-radius:0;padding:18px 16px}}}}</style></head>
<body><header><a href="/">%%NOME%%</a></header><main>{body}</main><footer><a href="/privacidade">Política de Privacidade</a> · <a href="/termos">Termos de Serviço</a> · %%NOME%%%%CREDITOS%%</footer></body></html>'''
legal = {
  '/privacidade': LEGAL_TPL.format(title='Política de Privacidade', body=(src / 'legal' / 'privacidade.html').read_text(encoding='utf-8')),
  '/termos': LEGAL_TPL.format(title='Termos de Serviço', body=(src / 'legal' / 'termos.html').read_text(encoding='utf-8')),
}
server = r'''// PsiCuidar – servidor (Railway / Bun). Gerado por scripts/build.py — edite src/ e rode o build.
const HTML = __HTML__;
const SVG = __SVG__;
const PNGS = Object.fromEntries(Object.entries(__PNGS__).map(([k, v]) => [k, Uint8Array.from(atob(v), c => c.charCodeAt(0))]));
const FONTS = Object.fromEntries(Object.entries(__FONTS__).map(([k, v]) => [k, Uint8Array.from(atob(v), c => c.charCodeAt(0))]));
const SW = __SW__;
const LEGAL = __LEGAL__;
const URL_SB = Bun.env.SUPABASE_URL || "";
const KEY_SB = Bun.env.SUPABASE_KEY || "";
let ICE = [];
try { ICE = JSON.parse(Bun.env.ICE_SERVERS || "[]"); } catch { ICE = []; }
// TURN da Cloudflare (retransmite a chamada quando a ligação direta não fecha: 4G, CGNAT, redes de empresa).
// Credenciais temporárias geradas no servidor; o token nunca vai para o navegador.
const CF_TURN_KEY_ID = (Bun.env.CF_TURN_KEY_ID || "").trim(), CF_TURN_API_TOKEN = (Bun.env.CF_TURN_API_TOKEN || "").trim();
let turnCache = { at: 0, servers: [] };
// TURN da Metered (plano grátis, sem cartão): METERED_DOMAIN = <app>.metered.live, METERED_API_KEY = chave da API de credenciais
const METERED_DOMAIN = (Bun.env.METERED_DOMAIN || "").trim().replace(/^https?:\/\//, "").replace(/\/.*$/, ""), METERED_API_KEY = (Bun.env.METERED_API_KEY || "").trim();
async function turnServers() {
  if (Date.now() - turnCache.at < 6 * 3600e3 && turnCache.servers.length) return turnCache.servers;
  if (METERED_DOMAIN && METERED_API_KEY) {
    try {
      const r = await fetch(`https://${METERED_DOMAIN}/api/v1/turn/credentials?apiKey=${encodeURIComponent(METERED_API_KEY)}`, { signal: AbortSignal.timeout(5000) });
      if (!r.ok) { console.error("TURN metered:", r.status, await r.text().catch(() => "")); return turnCache.servers; }
      const j = await r.json();
      const list = Array.isArray(j) ? j : Array.isArray(j.iceServers) ? j.iceServers : [];
      turnCache = { at: Date.now(), servers: list };
      return list;
    } catch (e) { console.error("TURN metered:", e.message); return turnCache.servers; }
  }
  if (!CF_TURN_KEY_ID || !CF_TURN_API_TOKEN) return [];
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${CF_TURN_KEY_ID}/credentials/generate-ice-servers`, { method: "POST", headers: { Authorization: "Bearer " + CF_TURN_API_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ ttl: 86400 }), signal: AbortSignal.timeout(5000) });
    if (!r.ok) { console.error("TURN cloudflare:", r.status, await r.text().catch(() => "")); return turnCache.servers; }
    const j = await r.json();
    const list = Array.isArray(j.iceServers) ? j.iceServers : j.iceServers ? [j.iceServers] : [];
    turnCache = { at: Date.now(), servers: list };
    return list;
  } catch (e) { console.error("TURN cloudflare:", e.message); return turnCache.servers; }
}
// identidade do sistema (Administração > Identidade): lida do banco, com cópia de 10 s; se o banco falhar, vale a última ou o padrão
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
let brand = { at: 0, v: null, p: null };
async function getBrand() {
  if (Date.now() - brand.at < 10000) return brand.v;
  brand.p ||= (async () => {
    try {
      const r = await fetch(URL_SB + "/rest/v1/platform_settings?select=*&id=eq.1", { headers: { apikey: KEY_SB, Accept: "application/json" }, signal: AbortSignal.timeout(2500) });
      const j = r.ok ? await r.json() : null; if (j?.[0]) brand.v = j[0]; else console.error("identidade:", r.status);
    } catch (e) { console.error("identidade:", e.message); }
    brand.at = Date.now(); brand.p = null; return brand.v;
  })();
  return brand.p;
}
const sub = (t, pares) => pares.reduce((a, [k, v]) => a.replaceAll(k, () => v), t);
const iconOf = b => b?.icon_path ? URL_SB + "/storage/v1/object/public/marcas/" + b.icon_path : "/icon.svg";
function pageFor(b) {
  const cfg = JSON.stringify({ url: URL_SB, key: KEY_SB, ice: ICE, ...(b ? { brand: b } : {}) }).replace(/</g, "\\u003c");
  let h = HTML.replace('/*CONFIG*/{url:"",key:"",ice:[]}', () => cfg);
  if (b) h = h.replace(/<title>.*?<\/title>/, () => "<title>" + esc(b.system_name + (b.slogan ? " · " + b.slogan : "")) + "</title>").replace('name="theme-color" content="#2F3F8F"', () => 'name="theme-color" content="' + esc(b.color_primary) + '"').replace('rel="icon" href="/icon.svg" type="image/svg+xml"', () => 'rel="icon" href="' + esc(iconOf(b)) + '"');
  return h;
}
// página pronta e comprimida uma vez por versão da identidade
let pageC = { b: undefined, v: null };
function pageOf(b) {
  const k = JSON.stringify(b || null); if (pageC.b === k) return pageC.v;
  const html = pageFor(b); pageC = { b: k, v: { html, gz: Bun.gzipSync(Buffer.from(html), { level: 9 }), tag: '"' + Bun.hash(html).toString(36) + '"' } }; return pageC.v;
}
function legalFor(html, b) {
  const n = esc(b?.system_name || "PsiCuidar"), cor = b?.color_primary || "#2F3F8F";
  const cred = b ? [b.show_creation && b.footer_creation, b.show_idea && b.footer_idea].filter(Boolean).join(" · ") : "Criação e desenvolvimento: Mh.cuidarsaude@gmail.com · Ideia: FÁBIO RIBEIRO ARAÚJO / PSICÓLOGO";
  return sub(html, [["%%NOME%%", n], ["%%CREDITOS%%", (cred ? "<br>" + esc(cred) : "") + (b?.footer_text ? "<br>" + esc(b.footer_text) : "")], ["%%EMAIL%%", esc(b?.contact_email || "mh.cuidarsaude@gmail.com")], ["#2F3F8F", cor]]);
}
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob: " + URL_SB,
  "media-src 'self' blob:",
  "connect-src 'self' wss: ws: " + URL_SB,
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");
const sec = { "Content-Security-Policy": csp, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Strict-Transport-Security": "max-age=31536000", "Permissions-Policy": "camera=(self), microphone=(self), display-capture=(self), geolocation=()" };
const manifestFor = b => JSON.stringify({ name: b?.system_name || "PsiCuidar", short_name: b?.system_name || "PsiCuidar", description: b?.slogan || "Consultório de psicologia online", start_url: "/", display: "standalone", background_color: "#f6f7fc", theme_color: b?.color_primary || "#2F3F8F", lang: "pt-BR", icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }, { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }] });

// salas de vídeo: só repassa a sinalização WebRTC entre os 2 participantes (psicólogo(a) e paciente) da mesma consulta
const rooms = new Map();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const others = (ws) => [...(rooms.get(ws.data.room) || [])].filter(x => x !== ws);

const CANON = String(Bun.env.CANONICAL_HOST || "").trim().toLowerCase();
Bun.serve({
  port: Number(Bun.env.PORT || 3000),
  async fetch(req, server) {
    const { pathname, search, host, searchParams } = new URL(req.url);
    if (pathname === "/health") return new Response("ok");
    if (pathname === "/ice") return turnServers().then(t => new Response(JSON.stringify({ iceServers: [...ICE, ...t] }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }));
    if (pathname === "/ws") {
      const room = searchParams.get("room") || "", role = searchParams.get("role") === "medico" ? "medico" : "paciente";
      if (!UUID.test(room)) return new Response("sala inválida", { status: 400 });
      // sid = identificador da página aberta (distingue "a mesma página reconectando" de "outra aba/aparelho")
      const sid = (searchParams.get("sid") || "").replace(/[^a-z0-9-]/gi, "").slice(0, 40);
      if (server.upgrade(req, { data: { room, role, sid } })) return;
      return new Response("upgrade falhou", { status: 400 });
    }
    if (CANON && host !== CANON) return new Response(null, { status: 301, headers: { Location: "https://" + CANON + pathname + search } });
    if (SVG[pathname.slice(1)]) return new Response(SVG[pathname.slice(1)], { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" } });
    const png = PNGS[pathname.slice(1)];
    if (png) return new Response(png, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
    const font = FONTS[pathname.slice(1)];
    if (font) return new Response(font, { headers: { "Content-Type": "font/woff2", "Cache-Control": "public, max-age=31536000, immutable" } });
    if (pathname === "/sw.js") return new Response(SW, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache", "Service-Worker-Allowed": "/" } });
    if (LEGAL[pathname]) return new Response(legalFor(LEGAL[pathname], await getBrand()), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" } });
    if (pathname === "/manifest.webmanifest") return new Response(manifestFor(await getBrand()), { headers: { "Content-Type": "application/manifest+json" } });
    const pg = pageOf(await getBrand()), hd = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "ETag": pg.tag, "Vary": "Accept-Encoding", ...sec };
    if ((req.headers.get("if-none-match") || "").replace(/^W\//, "") === pg.tag) return new Response(null, { status: 304, headers: hd });
    return /\bgzip\b/.test(req.headers.get("accept-encoding") || "") ? new Response(pg.gz, { headers: { ...hd, "Content-Encoding": "gzip" } }) : new Response(pg.html, { headers: hd });
  },
  websocket: {
    maxPayloadLength: 64 * 1024,
    idleTimeout: 120,
    open(ws) {
      let set = rooms.get(ws.data.room);
      if (!set) { set = new Set(); rooms.set(ws.data.room, set); }
      // mesma pessoa reconectando (outra aba/queda): derruba a conexão antiga do mesmo papel
      // (o cliente derrubado com 4000 não reconecta sozinho: assim duas abas não ficam se derrubando em loop)
      for (const x of set) if (x.data.role === ws.data.role) { set.delete(x); try { x.close(4000, "substituida"); } catch {} }
      if (set.size >= 2) { ws.send(JSON.stringify({ t: "full" })); ws.close(4001, "cheia"); return; }
      set.add(ws);
      const o1 = others(ws)[0];
      ws.send(JSON.stringify({ t: "peers", n: set.size - 1, sid: o1 ? o1.data.sid : "" }));
      for (const o of others(ws)) o.send(JSON.stringify({ t: "joined", role: ws.data.role, sid: ws.data.sid }));
    },
    message(ws, msg) {
      if (typeof msg !== "string" || msg.length > 60000) return;
      let m; try { m = JSON.parse(msg); } catch { return; }
      if (!m || m.t === "ping") return;
      if (!["offer", "answer", "ice", "chat", "end"].includes(m.t)) return;
      if (m.t === "end" && ws.data.role !== "medico") return;
      if (m.t === "chat") m = { t: "chat", text: String(m.text || "").slice(0, 2000) };
      const s = JSON.stringify(m);
      for (const o of others(ws)) o.send(s);
    },
    close(ws) {
      const set = rooms.get(ws.data.room); if (!set || !set.has(ws)) return;
      set.delete(ws);
      for (const o of set) o.send(JSON.stringify({ t: "left", role: ws.data.role }));
      if (!set.size) rooms.delete(ws.data.room);
    },
  },
});
console.log("PsiCuidar no ar");
'''
server = server.replace('__HTML__', json.dumps(out, ensure_ascii=False)).replace('__SVG__', json.dumps(svg)).replace('__PNGS__', json.dumps(pngs)).replace('__FONTS__', json.dumps(fonts)).replace('__SW__', json.dumps(sw)).replace('__LEGAL__', json.dumps(legal, ensure_ascii=False))
(dist / 'index.tsx').write_text(server)
print('ok', len(out), 'bytes html;', len(server), 'bytes server')
