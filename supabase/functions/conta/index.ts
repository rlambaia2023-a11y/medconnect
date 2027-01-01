// ConsultaOn — contas: cadastro de médico e paciente, cadastro de paciente pela equipe com link de validação, e troca de senha.
import { createClient } from "npm:@supabase/supabase-js@2";
const URL = Deno.env.get("SUPABASE_URL")!, SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL, SR, { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (m: string, s = 400) => out({ error: m }, s);
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const slugify = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^(dra?|dr)\.?\s+/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "consultorio";

const isAdminEmail = async (e: string) => !!(await admin.from("platform_admins").select("email").eq("email", e.toLowerCase()).maybeSingle()).data;
// o consultório só define senha ou convida contas que são apenas pacientes dele: nunca o master, um médico/equipe ou paciente de outro consultório
async function onlyPatientOf(userId: string, clinicId: string) {
  const { data: u } = await admin.auth.admin.getUserById(userId);
  if (!u?.user || await isAdminEmail(u.user.email || "")) return false;
  const { data: ms, error: e1 } = await admin.from("clinic_members").select("user_id").eq("user_id", userId).limit(1);
  if (e1 || ms?.length) return false;
  const { data: ps, error } = await admin.from("patients").select("clinic_id").eq("user_id", userId);
  return !error && (ps || []).every((x: any) => x.clinic_id === clinicId);
}

async function createUser(email: string, password: string, name: string) {
  if (!emailOk(email)) throw new Error("E-mail inválido.");
  if (!password || password.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) throw new Error("Este e-mail já tem conta no ConsultaOn. Use \"Entrar\" (ou \"Esqueci a senha\").");
    throw new Error(error.message);
  }
  return data.user!;
}

const SITE = Deno.env.get("SITE_URL") || "https://medconecta-web-production.up.railway.app";
const esc = (t: string) => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const maskEmail = (e: string) => e.replace(/^(.{2}).*(@.*)$/, "$1•••$2");
const randPw = () => crypto.randomUUID() + "Aa1!";

async function sendEmail(to: string, name: string, subject: string, html: string): Promise<boolean> {
  const key = Deno.env.get("BREVO_API_KEY");
  if (!key) return false;
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST", headers: { "api-key": key, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: "ConsultaOn", email: Deno.env.get("BREVO_SENDER") || "mh.cuidarsaude@gmail.com" }, to: [{ email: to, name }], subject, htmlContent: html }),
  });
  if (!r.ok) console.error("brevo", r.status, await r.text());
  return r.ok;
}
function inviteHtml(c: any, name: string, link: string) {
  const cor = /^#[0-9a-f]{6}$/i.test(c.color_primary || "") ? c.color_primary : "#00628C";
  return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#141a33">
  <h2 style="color:${cor}">${esc(c.name)}</h2>
  <p>Olá, ${esc(name.split(" ")[0])}!</p>
  <p>O consultório <b>${esc(c.name)}</b>${c.doctor_name ? ` (${esc(c.doctor_name)})` : ""} fez o seu cadastro para atendimento online.</p>
  <p>Para confirmar seus dados e criar sua senha de acesso, toque no botão:</p>
  <p style="text-align:center;margin:28px 0"><a href="${link}" style="background:${cor};color:#fff;padding:14px 26px;border-radius:10px;text-decoration:none;font-weight:bold">Validar meu cadastro</a></p>
  <p style="font-size:13px;color:#555">Se o botão não abrir, copie este endereço no navegador:<br>${link}</p>
  <p style="font-size:13px;color:#555">O link vale por 7 dias. Se você não reconhece este cadastro, ignore este e-mail.</p>
  <hr style="border:0;border-top:1px solid #e2e9ef"><p style="font-size:12px;color:#7b879c">ConsultaOn · Conecte seu consultório ao mundo.</p></div>`;
}
async function makeInvite(clinic: any, patient: any, userId: string, by: string | null) {
  await admin.from("patient_invites").update({ used_at: new Date().toISOString() }).eq("patient_id", patient.id).is("used_at", null);
  const { data: inv, error } = await admin.from("patient_invites").insert({ clinic_id: clinic.id, patient_id: patient.id, user_id: userId, created_by: by }).select("token").single();
  if (error) throw new Error(error.message);
  const link = `${SITE}/#/ativar/${inv.token}`;
  const sent = patient.email ? await sendEmail(patient.email, patient.name, `${clinic.name}: valide seu cadastro no ConsultaOn`, inviteHtml(clinic, patient.name, link)) : false;
  if (sent) await admin.from("patient_invites").update({ email_sent: true }).eq("token", inv.token);
  return { link, email_sent: sent };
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
  const { data: me } = await admin.auth.getUser(jwt);
  if (!me?.user) return null;
  const staff = (await admin.from("clinic_members").select("user_id").eq("clinic_id", clinicId).eq("user_id", me.user.id).maybeSingle()).data;
  const isMaster = !!(await admin.from("platform_admins").select("email").eq("email", (me.user.email || "").toLowerCase()).maybeSingle()).data;
  if (isMaster) return me.user;
  return staff && await clinicIsApproved(clinicId) ? me.user : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("Método não permitido", 405);
  let b: any; try { b = await req.json(); } catch { return fail("Dados inválidos."); }
  const email = String(b.email || "").trim().toLowerCase();
  try {
    if (b.action === "signup_paciente") {
      const name = String(b.name || "").trim();
      if (name.length < 5) return fail("Informe o nome completo.");
      await createUser(email, String(b.password || ""), name);
      return out({ ok: true });
    }
    if (b.action === "signup_medico") {
      const doctor = String(b.doctor_name || "").trim();
      if (doctor.length < 5) return fail("Informe seu nome completo.");
      if (!String(b.council || "").trim()) return fail("Informe o registro profissional (ex.: CRM-BA 12345).");
      const user = await createUser(email, String(b.password || ""), doctor);
      let base = slugify(doctor), slug = base, n = 1;
      if (base.length < 3) base = slug = base + "-med";
      while ((await admin.from("clinics").select("id").eq("slug", slug).maybeSingle()).data) slug = `${base}-${++n}`;
      const { data: c, error } = await admin.from("clinics").insert({
        slug, name: String(b.clinic_name || "").trim() || doctor, doctor_name: doctor, council: String(b.council).trim(),
        specialty: String(b.specialty || "").trim() || null, whatsapp: String(b.whatsapp || "").replace(/\D/g, "") || null, email, owner_id: user.id,
      }).select().single();
      if (error) { await admin.auth.admin.deleteUser(user.id); throw new Error(error.message); }
      await admin.from("clinic_members").insert({ clinic_id: c.id, user_id: user.id, role: "medico", name: doctor, email });
      const av = [];
      for (let d = 1; d <= 5; d++) av.push({ clinic_id: c.id, weekday: d, start_time: "08:00", end_time: "12:00" }, { clinic_id: c.id, weekday: d, start_time: "14:00", end_time: "18:00" });
      await admin.from("availability").insert(av);
      await admin.from("consult_types").insert([
        { clinic_id: c.id, name: "Primeira consulta online", duration_min: 40, price: 250, sort: 1, description: "Avaliação completa por vídeo." },
        { clinic_id: c.id, name: "Retorno online", duration_min: 30, price: 150, sort: 2, description: "Acompanhamento e revisão de exames." },
      ]);
      return out({ ok: true, slug });
    }
    if (b.action === "definir_senha") {
      const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: me } = await admin.auth.getUser(jwt);
      if (!me?.user) return fail("Entre na sua conta.", 401);
      const pw = String(b.password || "");
      if (pw.length < 8) return fail("A senha precisa ter pelo menos 8 caracteres.");
      const isMaster = !!(await admin.from("platform_admins").select("email").eq("email", (me.user.email || "").toLowerCase()).maybeSingle()).data;
      let target: string | null = null;
      if (b.patient_id) {
        const { data: p } = await admin.from("patients").select("user_id, clinic_id").eq("id", b.patient_id).maybeSingle();
        if (!p?.user_id) return fail("Este paciente ainda não tem conta de acesso.");
        const staff = (await admin.from("clinic_members").select("user_id").eq("clinic_id", p.clinic_id).eq("user_id", me.user.id).maybeSingle()).data;
        if (!isMaster && !(staff && await clinicIsApproved(p.clinic_id))) return fail("Sem permissão.", 403);
        if (!isMaster && !await onlyPatientOf(p.user_id, p.clinic_id)) return fail("Esta pessoa usa a mesma conta em outro lugar. Por segurança, só ela pode trocar a própria senha.", 403);
        target = p.user_id;
      } else if (b.clinic_id && isMaster) {
        const { data: c } = await admin.from("clinics").select("owner_id").eq("id", b.clinic_id).maybeSingle();
        target = c?.owner_id || null;
      } else return fail("Sem permissão.", 403);
      if (!target) return fail("Conta não encontrada.");
      const { error } = await admin.auth.admin.updateUserById(target, { password: pw });
      if (error) throw new Error(error.message);
      return out({ ok: true });
    }
    if (b.action === "criar_paciente") {
      const clinicId = String(b.clinic_id || "");
      const me = await staffOf(req, clinicId);
      if (!me) return fail("Sem permissão.", 403);
      const name = String(b.name || "").trim(), cpf = String(b.cpf || "").replace(/\D/g, ""), phone = String(b.phone || "").replace(/\D/g, "");
      if (name.length < 5 || !name.includes(" ")) return fail("Informe o nome completo.");
      if (cpf.length !== 11) return fail("CPF inválido.");
      if (!b.birth_date) return fail("Informe a data de nascimento.");
      if (phone.length < 10) return fail("Informe o celular com DDD.");
      if (!emailOk(email)) return fail("E-mail inválido.");
      const dupe = (await admin.from("patients").select("id").eq("clinic_id", clinicId).eq("cpf", cpf).maybeSingle()).data;
      if (dupe) return fail("Já existe um paciente com esse CPF neste consultório.");
      const { data: clinic } = await admin.from("clinics").select("*").eq("id", clinicId).single();
      let userId: string | null = (await admin.rpc("user_id_by_email", { p_email: email })).data || null;
      let linked = false;
      if (userId) {
        linked = true;
        const already = (await admin.from("patients").select("id").eq("clinic_id", clinicId).eq("user_id", userId).maybeSingle()).data;
        if (already) return fail("Esse e-mail já é de um paciente deste consultório.");
      } else userId = (await createUser(email, randPw(), name)).id;
      const { data: p, error } = await admin.from("patients").insert({ clinic_id: clinicId, user_id: userId, name, cpf, birth_date: b.birth_date, phone, email, validated_at: linked ? new Date().toISOString() : null }).select("*").single();
      if (error) { if (!linked && userId) await admin.auth.admin.deleteUser(userId); throw new Error(error.message); }
      if (linked) {
        const link = `${SITE}/#/m/${clinic.slug}/entrar`;
        const sent = await sendEmail(email, name, `${clinic.name}: seu acesso no ConsultaOn`, `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto"><h2>${esc(clinic.name)}</h2><p>Olá, ${esc(name.split(" ")[0])}! O consultório ${esc(clinic.name)} adicionou você aos pacientes dele. Entre com o e-mail e a senha que você já usa no ConsultaOn:</p><p><a href="${link}">${link}</a></p></div>`);
        return out({ ok: true, patient_id: p.id, linked, link, email_sent: sent });
      }
      const inv = await makeInvite(clinic, p, userId!, me.id);
      return out({ ok: true, patient_id: p.id, linked, ...inv });
    }
    if (b.action === "reenviar_convite") {
      const { data: p } = await admin.from("patients").select("*").eq("id", b.patient_id).maybeSingle();
      if (!p) return fail("Paciente não encontrado.");
      const me = await staffOf(req, p.clinic_id);
      if (!me) return fail("Sem permissão.", 403);
      if (p.validated_at) return fail("Este paciente já validou o cadastro.");
      if (!p.email || !emailOk(p.email)) return fail("Cadastre um e-mail válido na ficha do paciente antes.");
      const { data: clinic } = await admin.from("clinics").select("*").eq("id", p.clinic_id).single();
      let userId = p.user_id;
      if (!userId) {
        const found = (await admin.rpc("user_id_by_email", { p_email: p.email })).data;
        if (found) {
          // já tem conta: liga a ficha e a pessoa entra com a senha dela; nada de link que troque senha
          const { error } = await admin.from("patients").update({ user_id: found, validated_at: new Date().toISOString() }).eq("id", p.id);
          if (error) return fail("Esse e-mail já é de outro paciente deste consultório.");
          return out({ ok: true, linked: true, link: `${SITE}/#/m/${clinic.slug}/entrar`, email_sent: false });
        }
        userId = (await createUser(p.email, randPw(), p.name)).id;
        await admin.from("patients").update({ user_id: userId }).eq("id", p.id);
      }
      if (!await onlyPatientOf(userId, p.clinic_id)) return fail("Esta pessoa já usa a conta em outro lugar. Peça para entrar com o e-mail e a senha dela.", 403);
      return out({ ok: true, ...(await makeInvite(clinic, p, userId, me.id)) });
    }
    if (b.action === "ver_convite" || b.action === "ativar") {
      const token = String(b.token || "");
      if (!/^[0-9a-f-]{36}$/i.test(token)) return fail("Link inválido.");
      const { data: inv } = await admin.from("patient_invites").select("*").eq("token", token).maybeSingle();
      if (!inv) return fail("Link inválido. Peça ao consultório para reenviar.");
      const { data: clinic } = await admin.from("clinics").select("name, doctor_name, council, slug, logo_path, color_primary, color_accent").eq("id", inv.clinic_id).single();
      const { data: p } = await admin.from("patients").select("id, name, email, validated_at").eq("id", inv.patient_id).single();
      const expired = new Date(inv.expires_at) < new Date();
      if (b.action === "ver_convite") return out({ ok: true, clinic, name: p.name.split(" ")[0], email: maskEmail(p.email || ""), validated: !!p.validated_at, used: !!inv.used_at, expired });
      if (p.validated_at) return fail("Este cadastro já foi validado. É só entrar com seu e-mail e senha.");
      if (inv.used_at) return fail("Este link foi substituído por um mais novo. Use o último link que o consultório enviou.");
      if (expired) return fail("Este link venceu. Peça ao consultório para reenviar.");
      const pw = String(b.password || "");
      if (pw.length < 8) return fail("A senha precisa ter pelo menos 8 caracteres.");
      if (!b.lgpd) return fail("É preciso aceitar o uso dos dados (LGPD).");
      if (!await onlyPatientOf(inv.user_id, inv.clinic_id)) return fail("Esta conta já está em uso. Entre com seu e-mail e senha.");
      const { error } = await admin.auth.admin.updateUserById(inv.user_id, { password: pw, email_confirm: true });
      if (error) throw new Error(error.message);
      const now = new Date().toISOString();
      await admin.from("patient_invites").update({ used_at: now }).eq("token", token);
      await admin.from("patients").update({ validated_at: now }).eq("id", p.id);
      return out({ ok: true, email: p.email, slug: clinic.slug });
    }
    return fail("Ação inválida.");
  } catch (e) { return fail((e as Error).message || "Erro inesperado."); }
});
