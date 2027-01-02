// PsiCuidar — contas: cadastro de psicólogo(a) e paciente, cadastro de paciente pela equipe com link de validação, e troca de senha.
import { createClient } from "npm:@supabase/supabase-js@2";
const URL = Deno.env.get("SUPABASE_URL")!, SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL, SR, { auth: { persistSession: false } });
const CONTRATO = `CONTRATO DE ATENDIMENTO PSICOLÓGICO ON-LINE

1. Quem atende
{{psicologo}}, psicólogo(a), {{crp}}. Você pode conferir o registro no cadastro público do Conselho Federal de Psicologia.

2. Como funciona
As sessões são por videochamada, no dia e horário combinados, com a duração informada no agendamento. O trabalho segue o Código de Ética Profissional do Psicólogo e a Resolução CFP nº 9/2024. O(a) psicólogo(a) avalia se o formato on-line é adequado ao seu caso e, se não for, indica atendimento presencial.

3. Sigilo e tecnologia
O que você conta é sigiloso, com as exceções previstas no Código de Ética, sempre limitadas ao estritamente necessário. As sessões acontecem na sala de vídeo do PsiCuidar, com transmissão criptografada, e não são gravadas por nenhuma das partes. O prontuário fica em sistema com acesso exclusivo do(a) psicólogo(a).

4. O que você precisa garantir
Um lugar reservado, boa conexão e, se possível, fones de ouvido. Avise se mais alguém estiver no ambiente ou se você for fazer a sessão de outra cidade.

5. Se a conexão cair
Tente entrar de novo pelo mesmo link. Se não der certo em 10 minutos, o(a) psicólogo(a) entra em contato pelo WhatsApp cadastrado para combinar como seguir.

6. Urgências
Este atendimento não é um serviço de emergência. Em risco imediato, ligue para o SAMU (192). O CVV (188) atende 24 horas, de graça. Em situação de risco, o(a) psicólogo(a) pode acionar o contato de emergência que você cadastrou e a rede de atendimento da sua cidade.

7. Valores, faltas e remarcações
O valor e as regras de pagamento aparecem no agendamento. Para cancelar ou remarcar, avise com antecedência pelo sistema ou pelo WhatsApp.

8. Seus direitos
Você pode fazer perguntas, pedir cópia do seu prontuário e encerrar o acompanhamento quando quiser. Seus dados são tratados conforme a LGPD (Lei nº 13.709/2018), só para o seu atendimento e para as obrigações legais de guarda.

9. Crianças e adolescentes
O atendimento de menores de 18 anos depende da autorização de pelo menos um responsável legal, que aceita este contrato.

10. Foro
Fica eleito o foro da jurisdição em que o(a) psicólogo(a) tem a inscrição profissional principal.`;
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (m: string, s = 400) => out({ error: m }, s);
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const slugify = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^(dra?|dr)\.?\s+/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "psicologia";

const sysName = async () => String((await admin.from("platform_settings").select("system_name").eq("id", 1).maybeSingle()).data?.system_name || "PsiCuidar");
const isAdminEmail = async (e: string) => !!(await admin.from("platform_admins").select("email").eq("email", e.toLowerCase()).maybeSingle()).data;
// o consultório só define senha ou convida contas que são apenas pacientes dele: nunca master, psicólogo(a) ou paciente de outro consultório
async function onlyPatientOf(userId: string, clinicId: string) {
  const { data: u } = await admin.auth.admin.getUserById(userId);
  if (!u?.user || await isAdminEmail(u.user.email || "")) return false;
  if ((await admin.from("clinic_members").select("user_id").eq("user_id", userId).limit(1)).data?.length) return false;
  const { data: ps, error } = await admin.from("patients").select("clinic_id").eq("user_id", userId);
  return !error && (ps || []).every((x: any) => x.clinic_id === clinicId);
}
// códigos por e-mail (esqueci a senha e confirmação do cadastro): só funcionam com a Brevo configurada nos segredos
const emailOn = () => !!(Deno.env.get("BREVO_API_KEY") && Deno.env.get("BREVO_SENDER"));
async function hmac(t: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(SR), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, "0")).join("");
}
const codeHash = (email: string, purpose: string, code: string) => hmac(`${purpose}:${email}:${code}`);
async function enviarCodigo(req: Request, email: string, purpose: "senha" | "confirmacao"): Promise<boolean> {
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
  const ip = await hmac("ip:" + (req.headers.get("x-forwarded-for") || "").split(",")[0].trim());
  const { data: pode, error } = await admin.rpc("codigo_emitir", { p_email: email, p_purpose: purpose, p_hash: await codeHash(email, purpose, code), p_ip: ip });
  if (error || pode !== true) return false;
  const nome = await sysName(), senha = purpose === "senha";
  return await sendEmail(email, email, senha ? `${nome}: código para redefinir a senha` : `${nome}: confirme seu e-mail`, `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#141a33"><h2>${esc(nome)}</h2><p>${senha ? "Use este código para criar uma senha nova:" : "Use este código para confirmar o seu e-mail:"}</p><p style="font-size:32px;letter-spacing:8px;font-weight:bold;text-align:center;margin:26px 0">${code}</p><p style="font-size:13px;color:#555">Vale por 15 minutos. Se não foi você que pediu, ignore este e-mail e não passe o código para ninguém.</p></div>`);
}
async function usarCodigo(email: string, purpose: string, code: unknown) {
  const c = String(code || "").replace(/\D/g, ""); if (c.length !== 6) return false;
  return (await admin.rpc("codigo_usar", { p_email: email, p_purpose: purpose, p_hash: await codeHash(email, purpose, c) })).data === true;
}

async function createUser(email: string, password: string, name: string, confirmar = false) {
  if (!emailOk(email)) throw new Error("E-mail inválido.");
  if (!password || password.length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");
  // a conta master nunca nasce por aqui: é criada direto no painel do Supabase
  if (await isAdminEmail(email)) throw new Error("Este e-mail não pode ser usado neste cadastro.");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: !confirmar, user_metadata: { name } });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) throw new Error("Este e-mail já tem conta aqui. Use \"Entrar\" (ou \"Esqueci a senha\").");
    throw new Error(error.message);
  }
  return data.user!;
}

const SITE = Deno.env.get("SITE_URL") || "https://psicuidar-web-production.up.railway.app";
const esc = (t: string) => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const maskEmail = (e: string) => e.replace(/^(.{2}).*(@.*)$/, "$1•••$2");
const randPw = () => crypto.randomUUID() + "Aa1!";

async function sendEmail(to: string, name: string, subject: string, html: string): Promise<boolean> {
  const key = Deno.env.get("BREVO_API_KEY"), from = Deno.env.get("BREVO_SENDER");
  if (!key || !from) return false;
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST", headers: { "api-key": key, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: await sysName(), email: from }, to: [{ email: to, name }], subject, htmlContent: html }),
  });
  if (!r.ok) console.error("brevo", r.status, await r.text());
  return r.ok;
}
function inviteHtml(c: any, name: string, link: string) {
  const cor = /^#[0-9a-f]{6}$/i.test(c.color_primary || "") ? c.color_primary : "#2F3F8F";
  return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#141a33">
  <h2 style="color:${cor}">${esc(c.name)}</h2>
  <p>Olá, ${esc(name.split(" ")[0])}!</p>
  <p>O consultório <b>${esc(c.name)}</b>${c.doctor_name ? ` (${esc(c.doctor_name)})` : ""} fez o seu cadastro para atendimento online.</p>
  <p>Para confirmar seus dados e criar sua senha de acesso, toque no botão:</p>
  <p style="text-align:center;margin:28px 0"><a href="${link}" style="background:${cor};color:#fff;padding:14px 26px;border-radius:10px;text-decoration:none;font-weight:bold">Validar meu cadastro</a></p>
  <p style="font-size:13px;color:#555">Se o botão não abrir, copie este endereço no navegador:<br>${link}</p>
  <p style="font-size:13px;color:#555">O link vale por 7 dias. Se você não reconhece este cadastro, ignore este e-mail.</p>
  <hr style="border:0;border-top:1px solid #e2e9ef"></div>`;
}
async function makeInvite(clinic: any, patient: any, userId: string, by: string | null) {
  await admin.from("patient_invites").update({ used_at: new Date().toISOString() }).eq("patient_id", patient.id).is("used_at", null);
  const { data: inv, error } = await admin.from("patient_invites").insert({ clinic_id: clinic.id, patient_id: patient.id, user_id: userId, created_by: by }).select("token").single();
  if (error) throw new Error(error.message);
  const link = `${SITE}/#/ativar/${inv.token}`;
  const sent = patient.email ? await sendEmail(patient.email, patient.name, `${clinic.name}: valide seu cadastro`, inviteHtml(clinic, patient.name, link)) : false;
  if (sent) await admin.from("patient_invites").update({ email_sent: true }).eq("token", inv.token);
  return { link, email_sent: sent };
}

async function clinicIsApproved(clinicId: string) {
  const { data: c } = await admin.from("clinics").select("approval").eq("id", clinicId).maybeSingle();
  return c?.approval === "aprovado";
}
async function masterOf(req: Request) {
  const { data: me } = await admin.auth.getUser((req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""));
  return me?.user && await isAdminEmail(me.user.email || "") ? me.user : null;
}
const registrar = (me: any, tipo: string, clinicId: string | null, motivo: string) => admin.from("eventos_auditoria").insert({ usuario_id: me.id, email: me.email, papel: "master", tipo, detalhe: { ...(clinicId ? { clinic_id: clinicId } : {}), motivo } });
async function staffOf(req: Request, clinicId: string) {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: me } = await admin.auth.getUser(jwt);
  if (!me?.user) return null;
  const staff = (await admin.from("clinic_members").select("user_id").eq("clinic_id", clinicId).eq("user_id", me.user.id).maybeSingle()).data;
  return staff && await clinicIsApproved(clinicId) ? me.user : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("Método não permitido", 405);
  let b: any; try { b = await req.json(); } catch { return fail("Dados inválidos."); }
  const email = String(b.email || "").trim().toLowerCase(), dig = (v: unknown) => String(v || "").replace(/\D/g, "");
  try {
    if (b.action === "signup_paciente") {
      const name = String(b.name || "").trim();
      if (name.length < 5) return fail("Informe o nome completo.");
      const conf = emailOn(), u = await createUser(email, String(b.password || ""), name, conf);
      if (b.slug) { // ficha no consultório, gravada já no cadastro
        const { error } = await admin.rpc("ficha_no_cadastro", { p_uid: u.id, p_email: email, p_slug: String(b.slug), p_name: name, p_cpf: String(b.cpf || ""), p_birth: b.birth || null, p_phone: String(b.phone || ""), p_extra: b.extra && typeof b.extra === "object" ? b.extra : {} });
        if (error) { await admin.auth.admin.deleteUser(u.id); return fail(error.message); }
      }
      return out({ ok: true, confirmar: conf, enviado: conf ? await enviarCodigo(req, email, "confirmacao") : false });
    }
    if (b.action === "recursos") return out({ email: emailOn() });
    if (b.action === "esqueci_senha") {
      if (!emailOn()) return fail("O envio de e-mail ainda não está ligado.", 503);
      if (!emailOk(email)) return fail("E-mail inválido.");
      if ((await admin.rpc("user_id_by_email", { p_email: email })).data) await enviarCodigo(req, email, "senha");
      return out({ ok: true }); // mesma resposta com ou sem conta
    }
    if (b.action === "redefinir_senha") {
      const pw = String(b.password || ""), min = await isAdminEmail(email) ? 12 : 8;
      if (pw.length < 8) return fail("A senha precisa ter pelo menos 8 caracteres.");
      const errado = "Código incorreto ou vencido. Confira os números ou peça outro.";
      const uid = (await admin.rpc("user_id_by_email", { p_email: email })).data;
      if (!uid || !await usarCodigo(email, "senha", b.code)) return fail(errado);
      if (pw.length < min) return fail("Para a administração, a senha precisa ter pelo menos 12 caracteres. Peça um código novo.");
      const { error } = await admin.auth.admin.updateUserById(uid, { password: pw, email_confirm: true });
      if (error) throw new Error(error.message);
      await admin.rpc("encerrar_sessoes", { p_uid: uid });
      return out({ ok: true });
    }
    if (b.action === "confirmar_email") {
      const uid = (await admin.rpc("user_id_by_email", { p_email: email })).data;
      if (!uid || !await usarCodigo(email, "confirmacao", b.code)) return fail("Código incorreto ou vencido. Confira os números ou peça outro.");
      const { error } = await admin.auth.admin.updateUserById(uid, { email_confirm: true });
      if (error) throw new Error(error.message);
      return out({ ok: true });
    }
    if (b.action === "reenviar_codigo") {
      if (!emailOn()) return fail("O envio de e-mail ainda não está ligado.", 503);
      const uid = (await admin.rpc("user_id_by_email", { p_email: email })).data;
      if (uid) { const { data: u } = await admin.auth.admin.getUserById(uid); if (u?.user && !u.user.email_confirmed_at) await enviarCodigo(req, email, "confirmacao"); }
      return out({ ok: true });
    }
    if (b.action === "master_email" || b.action === "master_excluir") {
      const me = await masterOf(req); if (!me) return fail("Sem permissão.", 403);
      const { data: c } = await admin.from("clinics").select("id, owner_id, doctor_name").eq("id", String(b.clinic_id || "")).maybeSingle();
      if (!c) return fail("Cadastro não encontrado.");
      const { data: u } = await admin.auth.admin.getUserById(c.owner_id);
      const ehMaster = await isAdminEmail(u?.user?.email || "");
      if (ehMaster) return fail("A conta da administração não pode ser alterada por aqui.");
      if (b.action === "master_email") {
        if (!emailOk(email)) return fail("E-mail inválido.");
        if (await isAdminEmail(email) || (await admin.rpc("user_id_by_email", { p_email: email })).data) return fail("Este e-mail já é usado por outra conta.");
        const { error } = await admin.auth.admin.updateUserById(c.owner_id, { email, email_confirm: true });
        if (error) throw new Error(error.message);
        await admin.from("clinic_members").update({ email }).eq("clinic_id", c.id).eq("user_id", c.owner_id);
        await admin.from("patients").update({ email }).eq("user_id", c.owner_id);
        await registrar(me, "email_alterado", c.id, c.doctor_name);
        return out({ ok: true });
      }
      const { count, error: e1 } = await admin.from("patients").select("id", { count: "exact", head: true }).eq("clinic_id", c.id);
      if (e1 || count === null) throw new Error("Não foi possível conferir os pacientes. Nada foi excluído.");
      if (count > 0) return fail("Este consultório já tem pacientes. O prontuário precisa ser guardado: use a situação “suspenso”.");
      const { error } = await admin.from("clinics").delete().eq("id", c.id);
      if (error) throw new Error(error.message);
      const outro = (await admin.from("patients").select("id").eq("user_id", c.owner_id).limit(1)).data?.length || (await admin.from("clinic_members").select("user_id").eq("user_id", c.owner_id).limit(1)).data?.length;
      if (!outro) await admin.auth.admin.deleteUser(c.owner_id);
      await registrar(me, "cadastro_excluido", null, c.doctor_name);
      return out({ ok: true });
    }
    if (b.action === "signup_medico" || b.action === "master_criar") {
      const master = b.action === "master_criar" ? await masterOf(req) : null;
      if (b.action === "master_criar" && !master) return fail("Sem permissão.", 403);
      const doctor = String(b.doctor_name || "").trim();
      if (doctor.length < 5) return fail("Informe seu nome completo.");
      const crp = String(b.council || "").replace(/\s+/g, "").toUpperCase().replace(/^CRP/, "");
      if (master && !crp) return fail("Informe o CRP.");
      if (crp && !/^\d{2}\/\d{3,6}$/.test(crp)) return fail("Informe o CRP com a região e o número, por exemplo 03/12345.");
      const conf = !master && emailOn(), user = await createUser(email, String(b.password || ""), doctor, conf);
      let base = slugify(doctor), slug = base, n = 1;
      if (base.length < 3) base = slug = base + "-psi";
      while ((await admin.from("clinics").select("id").eq("slug", slug).maybeSingle()).data) slug = `${base}-${++n}`;
      const { data: st } = await admin.from("platform_settings").select("system_name, color_primary, color_accent").eq("id", 1).maybeSingle();
      const { data: c, error } = await admin.from("clinics").insert({
        slug, name: String(b.clinic_name || "").trim() || doctor, doctor_name: doctor, council: crp ? "CRP " + crp : null, contract_text: CONTRATO.replaceAll("PsiCuidar", st?.system_name || "PsiCuidar"), ...(st ? { color_primary: st.color_primary, color_accent: st.color_accent } : {}), ...(master ? { approval: "aprovado" } : {}),
        specialty: String(b.specialty || "").trim() || null, whatsapp: String(b.whatsapp || "").replace(/\D/g, "") || null, email, owner_id: user.id,
      }).select().single();
      if (error) { await admin.auth.admin.deleteUser(user.id); throw new Error(error.message); }
      await admin.from("clinic_members").insert({ clinic_id: c.id, user_id: user.id, role: "psicologo", name: doctor, email });
      const av = [];
      for (let d = 1; d <= 5; d++) av.push({ clinic_id: c.id, weekday: d, start_time: "08:00", end_time: "12:00" }, { clinic_id: c.id, weekday: d, start_time: "14:00", end_time: "18:00" });
      await admin.from("availability").insert(av);
      await admin.from("consult_types").insert([
        { clinic_id: c.id, name: "Primeira sessão", duration_min: 50, price: 0, sort: 1, active: false, description: "Para a gente se conhecer e entender o que você busca." },
        { clinic_id: c.id, name: "Psicoterapia individual", duration_min: 50, price: 0, sort: 2, active: false, description: "Sessão por vídeo." },
      ]);
      if (master) await registrar(master, "psicologo_criado", c.id, doctor);
      return out({ ok: true, slug, confirmar: conf, enviado: conf ? await enviarCodigo(req, email, "confirmacao") : false });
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
        if (!(staff && await clinicIsApproved(p.clinic_id))) return fail("Sem permissão.", 403);
        if (!await onlyPatientOf(p.user_id, p.clinic_id)) return fail("Esta pessoa usa a mesma conta em outro consultório. Por segurança, só ela pode trocar a própria senha.", 403);
        target = p.user_id;
      } else if (b.clinic_id && isMaster) {
        const { data: c } = await admin.from("clinics").select("owner_id").eq("id", b.clinic_id).maybeSingle();
        target = c?.owner_id || null;
        if (target && await isAdminEmail((await admin.auth.admin.getUserById(target)).data?.user?.email || "")) return fail("Troque a sua senha em Administração, Minha conta.");
      } else return fail("Sem permissão.", 403);
      if (!target) return fail("Conta não encontrada.");
      const { error } = await admin.auth.admin.updateUserById(target, { password: pw });
      if (error) throw new Error(error.message);
      if (!b.patient_id) await registrar(me.user, "senha_redefinida", b.clinic_id, "");
      return out({ ok: true });
    }
    if (b.action === "criar_paciente") {
      const clinicId = String(b.clinic_id || "");
      const staff = await staffOf(req, clinicId), master = staff ? null : await masterOf(req), me = staff || master;
      if (!me || (master && !await clinicIsApproved(clinicId))) return fail("Sem permissão.", 403);
      const name = String(b.name || "").trim(), cpf = String(b.cpf || "").replace(/\D/g, ""), phone = String(b.phone || "").replace(/\D/g, "");
      if (name.length < 5 || !name.includes(" ")) return fail("Informe o nome completo.");
      if (cpf.length !== 11) return fail("CPF inválido.");
      if (!b.birth_date) return fail("Informe a data de nascimento.");
      if (phone.length < 10) return fail("Informe o celular com DDD.");
      if (!emailOk(email) && !(master && b.acesso === false && !email)) return fail("E-mail inválido.");
      const minor = new Date(b.birth_date) > new Date(new Date().setFullYear(new Date().getFullYear() - 18));
      if (minor && (!String(b.guardian_name || "").trim().includes(" ") || dig(b.guardian_cpf).length !== 11)) return fail("Paciente menor de 18 anos: informe nome e CPF do responsável legal.");
      const perfil: Record<string, string | null> = {};
      for (const k of ["gender", "marital_status", "occupation", "education", "address", "district", "city", "uf", "referral", "notes", "cep"]) perfil[k] = String(b[k] || "").trim().slice(0, k === "notes" ? 2000 : 200) || null;
      const extra = { ...perfil, social_name: b.social_name || null, emergency_name: b.emergency_name || null, emergency_phone: dig(b.emergency_phone) || null, session_city: b.session_city || null, guardian_name: minor ? b.guardian_name : null, guardian_cpf: minor ? dig(b.guardian_cpf) : null, guardian_phone: minor ? dig(b.guardian_phone) || null : null };
      const dupe = (await admin.from("patients").select("id").eq("clinic_id", clinicId).eq("cpf", cpf).maybeSingle()).data;
      if (dupe) return fail("Já existe um paciente com esse CPF neste consultório.");
      const { data: clinic } = await admin.from("clinics").select("*").eq("id", clinicId).single();
      let userId: string | null = (await admin.rpc("user_id_by_email", { p_email: email })).data || null;
      // cadastro feito pela administração: avisa quem atende e nunca devolve o link, que daria entrada na área do paciente
      const avisa = async (pid: string, sent: boolean) => {
        await admin.from("notifications").insert({ clinic_id: clinicId, kind: "paciente", text: `A administração cadastrou ${name}.${sent ? "" : " Envie o link de acesso pela ficha."}`, link: "#/paciente/" + pid });
        await registrar(master, "paciente_cadastrado", clinicId, "");
        return out({ ok: true, email_sent: sent });
      };
      if (master && b.acesso === false) {
        const { data: p0, error: e0 } = await admin.from("patients").insert({ clinic_id: clinicId, name, cpf, birth_date: b.birth_date, phone, email: email || null, ...extra }).select("id").single();
        if (e0) throw new Error(e0.message);
        return avisa(p0.id, false);
      }
      let linked = false;
      if (userId) {
        linked = true;
        const already = (await admin.from("patients").select("id").eq("clinic_id", clinicId).eq("user_id", userId).maybeSingle()).data;
        if (already) return fail("Esse e-mail já é de um paciente deste consultório.");
      } else userId = (await createUser(email, randPw(), name)).id;
      const { data: p, error } = await admin.from("patients").insert({ clinic_id: clinicId, user_id: userId, name, cpf, birth_date: b.birth_date, phone, email, ...extra, validated_at: linked ? new Date().toISOString() : null }).select("*").single();
      if (error) { if (!linked && userId) await admin.auth.admin.deleteUser(userId); throw new Error(error.message); }
      if (linked) {
        const link = `${SITE}/#/m/${clinic.slug}/entrar`;
        const sent = await sendEmail(email, name, `${clinic.name}: seu acesso`, `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto"><h2>${esc(clinic.name)}</h2><p>Olá, ${esc(name.split(" ")[0])}! O consultório ${esc(clinic.name)} adicionou você aos pacientes dele. Entre com o e-mail e a senha que você já usa aqui:</p><p><a href="${link}">${link}</a></p></div>`);
        if (master) return avisa(p.id, sent);
        return out({ ok: true, patient_id: p.id, linked, link, email_sent: sent });
      }
      const inv = await makeInvite(clinic, p, userId!, me.id);
      if (master) return avisa(p.id, inv.email_sent);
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
