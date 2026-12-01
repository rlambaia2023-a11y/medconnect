import json, pathlib, hashlib, base64
root = pathlib.Path(__file__).resolve().parent.parent
src = root / 'src'
FILES = ['core.js', 'shell.js', 'pages-public.js', 'pages-patient.js', 'pages-staff.js', 'pages-config.js', 'pages-room.js', 'pages-test.js']
html = (src / 'index.html').read_text()
css = (src / 'styles.css').read_text()
js = '\n'.join((src / f).read_text() for f in FILES)
out = html.replace('/*CSS*/', css).replace('/*JS*/', js.replace('</script', '<\\/script'))
dist = root / 'dist'; dist.mkdir(exist_ok=True)
(dist / 'index.html').write_text(out)
icons = src / 'icons'
svg = {'icon.svg': (icons / 'icon.svg').read_text(), 'logo.svg': (root / 'brand' / 'logo.svg').read_text()}
pngs = {f.name: base64.b64encode(f.read_bytes()).decode() for f in sorted(icons.glob('*.png'))}
sw = (src / 'sw.js').read_text().replace('__VER__', hashlib.sha1(out.encode()).hexdigest()[:10])
server = r'''// ConsultaOn – servidor (Railway / Bun). Gerado por scripts/build.py — edite src/ e rode o build.
const HTML = __HTML__;
const SVG = __SVG__;
const PNGS = Object.fromEntries(Object.entries(__PNGS__).map(([k, v]) => [k, Uint8Array.from(atob(v), c => c.charCodeAt(0))]));
const SW = __SW__;
const URL_SB = Bun.env.SUPABASE_URL || "";
const KEY_SB = Bun.env.SUPABASE_KEY || "";
let ICE = [];
try { ICE = JSON.parse(Bun.env.ICE_SERVERS || "[]"); } catch { ICE = []; }
const page = HTML.replace('/*CONFIG*/{url:"",key:"",ice:[]}', JSON.stringify({ url: URL_SB, key: KEY_SB, ice: ICE }).replace(/</g, "\\u003c"));
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data: blob: " + URL_SB,
  "media-src 'self' blob:",
  "connect-src 'self' wss: ws: " + URL_SB,
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");
const sec = { "Content-Security-Policy": csp, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Permissions-Policy": "camera=(self), microphone=(self), display-capture=(self), geolocation=()" };
const manifest = JSON.stringify({ name: "ConsultaOn", short_name: "ConsultaOn", description: "Conecte seu consultório ao mundo.", start_url: "/", display: "standalone", background_color: "#f6f9fb", theme_color: "#00628C", lang: "pt-BR", icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }, { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }] });

// salas de vídeo: só repassa a sinalização WebRTC entre os 2 participantes (médico e paciente) da mesma consulta
const rooms = new Map();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const others = (ws) => [...(rooms.get(ws.data.room) || [])].filter(x => x !== ws);

const CANON = String(Bun.env.CANONICAL_HOST || "").trim().toLowerCase();
Bun.serve({
  port: Number(Bun.env.PORT || 3000),
  fetch(req, server) {
    const { pathname, search, host, searchParams } = new URL(req.url);
    if (pathname === "/health") return new Response("ok");
    if (pathname === "/ws") {
      const room = searchParams.get("room") || "", role = searchParams.get("role") === "medico" ? "medico" : "paciente";
      if (!UUID.test(room)) return new Response("sala inválida", { status: 400 });
      if (server.upgrade(req, { data: { room, role } })) return;
      return new Response("upgrade falhou", { status: 400 });
    }
    if (CANON && host !== CANON) return new Response(null, { status: 301, headers: { Location: "https://" + CANON + pathname + search } });
    if (SVG[pathname.slice(1)]) return new Response(SVG[pathname.slice(1)], { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" } });
    const png = PNGS[pathname.slice(1)];
    if (png) return new Response(png, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
    if (pathname === "/sw.js") return new Response(SW, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache", "Service-Worker-Allowed": "/" } });
    if (pathname === "/manifest.webmanifest") return new Response(manifest, { headers: { "Content-Type": "application/manifest+json" } });
    return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", ...sec } });
  },
  websocket: {
    maxPayloadLength: 64 * 1024,
    idleTimeout: 120,
    open(ws) {
      let set = rooms.get(ws.data.room);
      if (!set) { set = new Set(); rooms.set(ws.data.room, set); }
      // mesma pessoa reconectando (outra aba/queda): derruba a conexão antiga do mesmo papel
      for (const x of set) if (x.data.role === ws.data.role) { set.delete(x); try { x.close(4000, "substituida"); } catch {} }
      if (set.size >= 2) { ws.send(JSON.stringify({ t: "full" })); ws.close(4001, "cheia"); return; }
      set.add(ws);
      ws.send(JSON.stringify({ t: "peers", n: set.size - 1 }));
      for (const o of others(ws)) o.send(JSON.stringify({ t: "joined", role: ws.data.role }));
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
console.log("ConsultaOn no ar");
'''
server = server.replace('__HTML__', json.dumps(out, ensure_ascii=False)).replace('__SVG__', json.dumps(svg)).replace('__PNGS__', json.dumps(pngs)).replace('__SW__', json.dumps(sw))
(dist / 'index.tsx').write_text(server)
print('ok', len(out), 'bytes html;', len(server), 'bytes server')
