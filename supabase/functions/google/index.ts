// ConsultaOn — integração Google por consultório: conectar a conta (OAuth), Agenda Google e e-mails pelo Gmail.
// Ações:
//   GET  ?code&state                → retorno do Google depois de autorizar (salva o token e volta para o sistema)
//   POST {action:'auth_url'}        → link para conectar (equipe do consultório)
//   POST {action:'test'}            → cria/apaga um evento de teste e manda um e-mail de teste para a própria conta
//   POST {action:'disconnect'}      → revoga e apaga a conexão
//   POST {action:'sync'}            → chamado pelo gatilho do banco (x-sync-secret) a cada consulta nova/alterada
// Segredos (Supabase → Edge Functions → Secrets): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET. SITE_URL é opcional.
import { createClient } from "npm:@supabase/supabase-js@2";
const SB_URL = Deno.env.get("SUPABASE_URL")!, SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SB_URL, SR, { auth: { persistSession: false } });
const CID = Deno.env.get("GOOGLE_CLIENT_ID") || "", CSECRET = Deno.env.get("GOOGLE_CLIENT_SECRET") || "";
const SITE = (Deno.env.get("SITE_URL") || "https://medconecta-web-production.up.railway.app").replace(/\/$/, "");
const REDIRECT = `${SB_URL}/functions/v1/google`;
const TZ = "America/Sao_Paulo";
const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/gmail.send"];
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (m: string, s = 400) => out({ error: m }, s);
const back = (q: string) => new Response(null, { status: 302, headers: { Location: `${SITE}/#/google?${q}` } });
const esc = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/* ---------- utilitários ---------- */
const enc = new TextEncoder();
function b64(bytes: Uint8Array) { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); }
const b64u = (bytes: Uint8Array) => b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
let SECRET = "";
async function secret() { if (!SECRET) SECRET = (await admin.from("app_secrets").select("value").eq("name", "google_sync").single()).data?.value || ""; return SECRET; }
async function hmac(data: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(await secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(data))));
}
async function signState(o: Record<string, unknown>) { const p = b64u(enc.encode(JSON.stringify(o))); return p + "." + await hmac(p); }
async function readState(s: string) {
  const [p, sig] = String(s || "").split("."); if (!p || !sig || sig !== await hmac(p)) return null;
  const o = JSON.parse(new TextDecoder().decode(fromB64u(p))); return o.e > Date.now() ? o : null;
}

/* aprovação do cadastro pelo master (mesma regra da tela e da migração 013):
   pendente/recusado não opera o consultório nem chamando a função direto;
   quem já estava, quem está ativo e o master nunca são travados */
const APPROVAL_SINCE = Date.parse("2026-12-22T11:53:00Z");
function clinicApproved(c: any) {
  if (!c) return false;
  const m = String(c.master_notes || "").match(/\[consultaon:aprovacao=(pendente|aprovado|recusado)\]/);
  if (m) return m[1] === "aprovado";
  if (c.plan_status === "ativo") return true;
  const created = Date.parse(c.created_at || "");
  return !created || created < APPROVAL_SINCE;
}
async function clinicIsApproved(clinicId: string) {
  const { data: c } = await admin.from("clinics").select("plan_status,created_at,master_notes").eq("id", clinicId).maybeSingle();
  return clinicApproved(c);
}
async function staffOf(req: Request, clinicId: string) {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt || !clinicId) return null;
  const { data: me } = await admin.auth.getUser(jwt);
  if (!me?.user) return null;
  const staff = (await admin.from("clinic_members").select("user_id").eq("clinic_id", clinicId).eq("user_id", me.user.id).maybeSingle()).data;
  const isMaster = !!(await admin.from("platform_admins").select("email").eq("email", (me.user.email || "").toLowerCase()).maybeSingle()).data;
  if (isMaster) return me.user;
  return staff && await clinicIsApproved(clinicId) ? me.user : null;
}
const fDT = (d: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
const BRL = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/* ---------- Google ---------- */
async function tokenFromRefresh(link: any): Promise<string> {
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: CID, client_secret: CSECRET, refresh_token: link.refresh_token, grant_type: "refresh_token" }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j.error === "invalid_grant" ? "A conexão com o Google expirou ou foi removida. Conecte de novo." : `Google recusou o acesso (${j.error || r.status}).`;
    await admin.from("google_links").update({ last_error: msg }).eq("clinic_id", link.clinic_id);
    throw new Error(msg);
  }
  return j.access_token;
}
async function gapi(token: string, url: string, init: RequestInit = {}) {
  const r = await fetch(url, { ...init, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", ...(init.headers || {}) } });
  if (r.status === 204) return { ok: true, status: 204, data: null };
  const data = await r.json().catch(() => null);
  return { ok: r.ok, status: r.status, data };
}
const mimeWord = (s: string) => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(enc.encode(s))}?=`;
async function sendMail(token: string, from: { name: string; email: string }, to: { name: string; email: string }, subject: string, html: string, replyTo?: string) {
  const body = b64(enc.encode(html)).replace(/.{76}/g, "$&\r\n");
  const raw = [
    `From: ${mimeWord(from.name.replace(/["<>]/g, ""))} <${from.email}>`,
    `To: ${mimeWord((to.name || "").replace(/["<>]/g, ""))} <${to.email}>`,
    ...(replyTo ? [`Reply-To: ${replyTo}`] : []),
    `Subject: ${mimeWord(subject)}`,
    "MIME-Version: 1.0", "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", body,
  ].join("\r\n");
  const r = await gapi(token, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", body: JSON.stringify({ raw: b64u(enc.encode(raw)) }) });
  if (!r.ok) throw new Error(`Gmail: ${r.data?.error?.message || r.status}`);
}
// envio pela Brevo (mesma conta usada no link de validação do cadastro)
async function sendBrevo(c: any, to: { name: string; email: string }, subject: string, html: string): Promise<boolean> {
  const key = Deno.env.get("BREVO_API_KEY");
  if (!key) return false;
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST", headers: { "api-key": key, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: String(c.name || "ConsultaOn").slice(0, 70), email: Deno.env.get("BREVO_SENDER") || "mh.cuidarsaude@gmail.com" }, to: [{ email: to.email, name: to.name }], ...(c.email ? { replyTo: { email: c.email } } : {}), subject, htmlContent: html }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
  return true;
}
function mailHtml(c: any, title: string, lines: string[], btn?: { text: string; url: string }) {
  const cor = /^#[0-9a-f]{6}$/i.test(c.color_primary || "") ? c.color_primary : "#00628C";
  return `<div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;color:#141a33">
  <h2 style="color:${cor};margin-bottom:4px">${esc(c.name)}</h2>${c.doctor_name ? `<div style="color:#5b6680;font-size:13px">${esc(c.doctor_name)}${c.council ? " · " + esc(c.council) : ""}</div>` : ""}
  <h3 style="margin-top:22px">${esc(title)}</h3>
  ${lines.map(l => `<p style="line-height:1.5">${l}</p>`).join("")}
  ${btn ? `<p style="text-align:center;margin:28px 0"><a href="${btn.url}" style="background:${cor};color:#fff;padding:14px 26px;border-radius:10px;text-decoration:none;font-weight:bold">${esc(btn.text)}</a></p><p style="font-size:12px;color:#7b879c">Se o botão não abrir, copie: ${btn.url}</p>` : ""}
  ${c.whatsapp ? `<p style="font-size:13px;color:#555">Dúvidas: WhatsApp ${esc(c.whatsapp)}</p>` : ""}
  <hr style="border:0;border-top:1px solid #e2e9ef"><p style="font-size:12px;color:#7b879c">Enviado pelo ConsultaOn em nome de ${esc(c.name)}.</p></div>`;
}
const STLABEL: Record<string, string> = { aguardando_pagamento: "Aguardando pagamento", confirmado: "Confirmada", em_atendimento: "Em atendimento", finalizada: "Finalizada", faltou: "Faltou", cancelado: "Cancelada" };

/* ---------- sincronizar uma consulta ---------- */
async function sync(apptId: string, kind: string, oldSt: string | null, newSt: string) {
  const a = (await admin.from("appointments").select("*").eq("id", apptId).maybeSingle()).data; if (!a) return { skip: "consulta não encontrada" };
  // sem Google conectado (ou Google indisponível) o e-mail com o link da sala sai pela Brevo, igual ao link de validação
  const link = CID && CSECRET ? (await admin.from("google_links").select("*").eq("clinic_id", a.clinic_id).maybeSingle()).data : null;
  const [c, p] = await Promise.all([
    admin.from("clinics").select("*").eq("id", a.clinic_id).single().then(r => r.data),
    admin.from("patients").select("id,name,email,phone").eq("id", a.patient_id).maybeSingle().then(r => r.data),
  ]);
  let token = "", tokErr = "";
  if (link) { try { token = await tokenFromRefresh(link); } catch (e) { tokErr = (e as Error).message; } }
  const roomUrl = `${SITE}/#/sala/${a.id}`, areaUrl = `${SITE}/#/m/${c.slug}/entrar`;
  const done: string[] = [];
  const errors: string[] = tokErr ? [tokErr] : [];

  // Agenda Google
  if (link && token && link.sync_calendar) {
    try {
      const cal = encodeURIComponent(link.calendar_id || "primary");
      const base = `https://www.googleapis.com/calendar/v3/calendars/${cal}/events`;
      if (["cancelado"].includes(a.status)) {
        if (a.gcal_event_id) { await gapi(token, `${base}/${a.gcal_event_id}?sendUpdates=none`, { method: "DELETE" }); await admin.from("appointments").update({ gcal_event_id: null }).eq("id", a.id); done.push("evento removido"); }
      } else {
        const ev = {
          summary: `${a.status === "confirmado" || a.status === "em_atendimento" ? "" : `[${STLABEL[a.status] || a.status}] `}Consulta online · ${p?.name || "Paciente"}`,
          description: [`Tipo: ${a.type_name || "Consulta"}`, `Valor: ${BRL(a.fee)}`, `Paciente: ${p?.name || ""}`, p?.phone ? `WhatsApp: ${p.phone}` : "", p?.email ? `E-mail: ${p.email}` : "", a.reason ? `Motivo: ${a.reason}` : "", "", `Sala de vídeo: ${roomUrl}`, `Abrir no ConsultaOn: ${SITE}/#/consulta/${a.id}`].filter(x => x !== "").join("\n"),
          start: { dateTime: new Date(a.starts_at).toISOString(), timeZone: TZ },
          end: { dateTime: new Date(a.ends_at).toISOString(), timeZone: TZ },
          location: roomUrl,
          colorId: a.status === "confirmado" ? "10" : a.status === "aguardando_pagamento" ? "5" : a.status === "faltou" ? "11" : "8",
          extendedProperties: { private: { consultaon: a.id } },
        };
        let r = a.gcal_event_id ? await gapi(token, `${base}/${a.gcal_event_id}?sendUpdates=none`, { method: "PATCH", body: JSON.stringify(ev) }) : null;
        if (!r || r.status === 404 || r.status === 410) {
          r = await gapi(token, `${base}?sendUpdates=none`, { method: "POST", body: JSON.stringify(ev) });
          if (r.ok) await admin.from("appointments").update({ gcal_event_id: r.data.id }).eq("id", a.id);
        }
        if (!r.ok) throw new Error(`Agenda: ${r.data?.error?.message || r.status}`);
        done.push("agenda ok");
      }
    } catch (e) { errors.push((e as Error).message); }
  }

  // E-mail ao paciente: pelo Gmail do consultório quando conectado; senão (ou se o Gmail falhar) pela Brevo
  if (p?.email && (!link || link.send_emails)) {
    let mail: { subject: string; title: string; lines: string[]; btn?: { text: string; url: string } } | null = null;
    const when = `<b>${esc(fDT(a.starts_at))}</b>`;
    const first = esc((p.name || "").split(" ")[0]);
    if (kind === "nova") {
      const pay = a.status === "aguardando_pagamento";
      mail = { subject: `Consulta agendada: ${fDT(a.starts_at)}`, title: "Sua consulta online foi agendada",
        lines: [`Olá, ${first}!`, `Sua consulta (${esc(a.type_name || "consulta")}) com ${esc(c.doctor_name)} está marcada para ${when}.`,
          pay ? `Para confirmar, faça o pagamento (${esc(BRL(a.fee))}) e envie o comprovante pela sua área do paciente.${c.pix_key ? ` Chave PIX: <b>${esc(c.pix_key)}</b>.` : ""}` : "No horário, entre pela sua área do paciente ou pelo link abaixo, permita câmera e microfone e aguarde na sala."],
        btn: pay ? { text: "Abrir minha área", url: areaUrl } : { text: "Entrar na consulta", url: roomUrl } };
    } else if (kind === "status" && newSt === "confirmado" && oldSt !== "confirmado" && oldSt !== "em_atendimento") {
      mail = { subject: `Consulta confirmada: ${fDT(a.starts_at)}`, title: "Consulta confirmada",
        lines: [`Olá, ${first}!`, `Sua consulta com ${esc(c.doctor_name)} está confirmada para ${when}.`, "No horário, toque no botão abaixo, permita câmera e microfone e aguarde na sala de espera. Se pedir login, use o e-mail e a senha do seu cadastro."],
        btn: { text: "Entrar na consulta", url: roomUrl } };
    } else if (kind === "status" && newSt === "cancelado") {
      mail = { subject: `Consulta cancelada: ${fDT(a.starts_at)}`, title: "Consulta cancelada",
        lines: [`Olá, ${first}.`, `Sua consulta de ${when} com ${esc(c.doctor_name)} foi cancelada.${a.cancel_reason ? ` Motivo: ${esc(a.cancel_reason)}.` : ""}`, "Se quiser, agende um novo horário pela página do consultório."],
        btn: { text: "Agendar novo horário", url: `${SITE}/#/m/${c.slug}` } };
    } else if (kind === "horario" && !["cancelado", "finalizada", "faltou"].includes(a.status)) {
      mail = { subject: `Consulta remarcada: ${fDT(a.starts_at)}`, title: "Sua consulta mudou de horário",
        lines: [`Olá, ${first}!`, `Sua consulta com ${esc(c.doctor_name)} agora é ${when}.`], btn: { text: "Abrir minha área", url: areaUrl } };
    }
    if (mail) {
      const html = mailHtml(c, mail.title, mail.lines, mail.btn);
      let sent = false;
      if (link && token) {
        try { await sendMail(token, { name: c.name, email: link.google_email }, { name: p.name, email: p.email }, mail.subject, html, c.email || undefined); sent = true; done.push("e-mail enviado"); }
        catch (e) { errors.push((e as Error).message); }
      }
      if (!sent) {
        try { if (await sendBrevo(c, { name: p.name, email: p.email }, mail.subject, html)) done.push("e-mail enviado (brevo)"); else errors.push("e-mail: envio automático não configurado (BREVO_API_KEY)"); }
        catch (e) { errors.push("brevo: " + (e as Error).message); }
      }
    }
  }
  if (!link) { if (errors.length) console.error("sync", a.id, errors.join(" · ")); return { done, errors }; }
  await admin.from("google_links").update({ last_sync_at: new Date().toISOString(), last_error: errors.length ? errors.join(" · ").slice(0, 500) : null }).eq("clinic_id", a.clinic_id);
  return { done, errors };
}

/* ---------- servidor ---------- */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const u = new URL(req.url);

  // retorno do Google (navegador do médico)
  if (req.method === "GET") {
    if (u.searchParams.get("error")) return back("erro=" + encodeURIComponent("Autorização cancelada no Google."));
    const st = await readState(u.searchParams.get("state") || "");
    const code = u.searchParams.get("code");
    if (!st || !code) return back("erro=" + encodeURIComponent("Link de autorização inválido ou vencido. Tente de novo."));
    try {
      const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: CID, client_secret: CSECRET, redirect_uri: REDIRECT, grant_type: "authorization_code" }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error_description || j.error || "falha no Google");
      const granted = String(j.scope || "");
      const email = JSON.parse(new TextDecoder().decode(fromB64u(String(j.id_token || "").split(".")[1] || ""))).email;
      if (!email) throw new Error("O Google não informou o e-mail da conta.");
      if (!j.refresh_token) throw new Error("O Google não liberou o acesso contínuo. Remova o acesso do ConsultaOn em myaccount.google.com/permissions e conecte de novo.");
      const missing = [!granted.includes("calendar.events") && "Agenda", !granted.includes("gmail.send") && "Gmail"].filter(Boolean);
      const old = (await admin.from("google_links").select("refresh_token,google_email").eq("clinic_id", st.c).maybeSingle()).data;
      const { error } = await admin.from("google_links").upsert({ clinic_id: st.c, google_email: email.toLowerCase(), refresh_token: j.refresh_token, connected_by: st.u, connected_at: new Date().toISOString(), last_error: missing.length ? `Permissão não concedida: ${missing.join(" e ")}. Conecte de novo e marque todas as caixas.` : null });
      if (error) throw new Error(error.message);
      // só revoga o token antigo se for OUTRA conta Google: revogar um token da mesma conta derruba a autorização inteira (inclusive o token novo)
      if (old?.refresh_token && old.refresh_token !== j.refresh_token && old.google_email !== email.toLowerCase()) fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(old.refresh_token), { method: "POST" }).catch(() => { });
      await admin.from("clinics").update({ google_email_hint: email.toLowerCase() }).eq("id", st.c);
      return back("ok=1");
    } catch (e) { return back("erro=" + encodeURIComponent((e as Error).message)); }
  }
  if (req.method !== "POST") return fail("Método não permitido", 405);
  let b: any; try { b = await req.json(); } catch { return fail("Dados inválidos."); }

  try {
    // gatilho do banco
    if (b.action === "sync") {
      if (!req.headers.get("x-sync-secret") || req.headers.get("x-sync-secret") !== await secret()) return fail("Não autorizado.", 401);
      const r = await sync(String(b.appointment_id || ""), String(b.kind || ""), b.old_status ?? null, String(b.new_status || ""));
      return out(r);
    }
    // checagem diária (pg_cron): renova o acesso de cada consultório; se cair, avisa no sino do sistema (uma vez)
    if (b.action === "health") {
      if (!req.headers.get("x-sync-secret") || req.headers.get("x-sync-secret") !== await secret()) return fail("Não autorizado.", 401);
      const links = (await admin.from("google_links").select("*")).data || [];
      const res: Record<string, string> = {};
      for (const l of links) {
        const hadError = !!l.last_error;
        try {
          await tokenFromRefresh(l);
          if (hadError && /expirou|recusou/.test(l.last_error)) await admin.from("google_links").update({ last_error: null }).eq("clinic_id", l.clinic_id);
          res[l.clinic_id] = "ok";
        } catch (e) {
          res[l.clinic_id] = "falhou";
          if (!hadError) await admin.from("notifications").insert({ clinic_id: l.clinic_id, kind: "google", text: `A conexão com o Google (${l.google_email}) caiu. Reconecte em "Google: agenda e e-mail" para a agenda e os e-mails voltarem a funcionar.`, link: "#/google" });
        }
      }
      return out({ checked: links.length, res });
    }

    const clinicId = String(b.clinic_id || "");
    const user = await staffOf(req, clinicId);
    if (!user) return fail("Sem permissão.", 403);

    if (b.action === "auth_url") {
      if (!CID || !CSECRET) return fail("A integração com o Google ainda não foi ativada no servidor (faltam as credenciais do Google Cloud).", 503);
      const hint = String(b.login_hint || "").trim().toLowerCase();
      const state = await signState({ c: clinicId, u: user.id, e: Date.now() + 15 * 60e3 });
      const q = new URLSearchParams({ client_id: CID, redirect_uri: REDIRECT, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent select_account", include_granted_scopes: "true", state });
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hint)) q.set("login_hint", hint);
      return out({ url: "https://accounts.google.com/o/oauth2/v2/auth?" + q });
    }

    const link = (await admin.from("google_links").select("*").eq("clinic_id", clinicId).maybeSingle()).data;
    if (b.action === "disconnect") {
      if (link) { fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(link.refresh_token), { method: "POST" }).catch(() => { }); await admin.from("google_links").delete().eq("clinic_id", clinicId); }
      return out({ ok: true });
    }
    if (b.action === "test") {
      if (!link) return fail("Conecte uma conta Google primeiro.");
      if (!CID || !CSECRET) return fail("Integração Google não ativada no servidor.", 503);
      const c = (await admin.from("clinics").select("*").eq("id", clinicId).single()).data;
      const token = await tokenFromRefresh(link);
      const res: Record<string, string> = {};
      try {
        const st = new Date(Date.now() + 3600e3), en = new Date(st.getTime() + 15 * 60e3);
        const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(link.calendar_id || "primary")}/events`;
        const r = await gapi(token, `${base}?sendUpdates=none`, { method: "POST", body: JSON.stringify({ summary: "Teste ConsultaOn (pode apagar)", start: { dateTime: st.toISOString() }, end: { dateTime: en.toISOString() } }) });
        if (!r.ok) throw new Error(r.data?.error?.message || String(r.status));
        if (!b.keep_event) await gapi(token, `${base}/${r.data.id}?sendUpdates=none`, { method: "DELETE" });
        res.agenda = "ok";
      } catch (e) { res.agenda = "erro: " + (e as Error).message; }
      try {
        await sendMail(token, { name: c.name, email: link.google_email }, { name: c.doctor_name, email: link.google_email }, "Teste ConsultaOn: e-mails pelo Gmail funcionando",
          mailHtml(c, "Tudo certo!", ["Este é um e-mail de teste do ConsultaOn.", "Os pacientes vão receber por esta conta os avisos de consulta agendada, confirmada, remarcada e cancelada."], { text: "Abrir o ConsultaOn", url: `${SITE}/#/google` }));
        res.email = "ok";
      } catch (e) { res.email = "erro: " + (e as Error).message; }
      const err = Object.values(res).filter(v => v !== "ok").join(" · ");
      await admin.from("google_links").update({ last_sync_at: new Date().toISOString(), last_error: err || null }).eq("clinic_id", clinicId);
      return out(res);
    }
    return fail("Ação desconhecida.");
  } catch (e) { console.error(e); return fail((e as Error).message || "Erro", 500); }
});
