// ConsultaOn — contas: cadastro de médico e paciente (conta já nasce confirmada), cadastro de paciente pela equipe e troca de senha.
import { createClient } from "npm:@supabase/supabase-js@2";
const URL = Deno.env.get("SUPABASE_URL")!, SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL, SR, { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (m: string, s = 400) => out({ error: m }, s);
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const slugify = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/^(dra?|dr)\.?\s+/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "consultorio";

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
        if (!staff && !isMaster) return fail("Sem permissão.", 403);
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
      const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: me } = await admin.auth.getUser(jwt);
      if (!me?.user) return fail("Entre na sua conta.", 401);
      const clinicId = String(b.clinic_id || "");
      const staff = (await admin.from("clinic_members").select("user_id").eq("clinic_id", clinicId).eq("user_id", me.user.id).maybeSingle()).data;
      const isMaster = !!(await admin.from("platform_admins").select("email").eq("email", (me.user.email || "").toLowerCase()).maybeSingle()).data;
      if (!staff && !isMaster) return fail("Sem permissão.", 403);
      const name = String(b.name || "").trim(), cpf = String(b.cpf || "").replace(/\D/g, ""), phone = String(b.phone || "").replace(/\D/g, "");
      if (name.length < 5 || !name.includes(" ")) return fail("Informe o nome completo.");
      if (cpf.length !== 11) return fail("CPF inválido.");
      if (!b.birth_date) return fail("Informe a data de nascimento.");
      if (phone.length < 10) return fail("Informe o celular com DDD.");
      if (!emailOk(email)) return fail("E-mail inválido.");
      const dupe = (await admin.from("patients").select("id").eq("clinic_id", clinicId).eq("cpf", cpf).maybeSingle()).data;
      if (dupe) return fail("Já existe um paciente com esse CPF neste consultório.");
      let userId: string | null = (await admin.rpc("user_id_by_email", { p_email: email })).data || null;
      let created = false, linked = false;
      if (userId) {
        linked = true;
        const already = (await admin.from("patients").select("id").eq("clinic_id", clinicId).eq("user_id", userId).maybeSingle()).data;
        if (already) return fail("Esse e-mail já é de um paciente deste consultório.");
      } else if (b.password) { userId = (await createUser(email, String(b.password), name)).id; created = true; }
      const { data: p, error } = await admin.from("patients").insert({ clinic_id: clinicId, user_id: userId, name, cpf, birth_date: b.birth_date, phone, email }).select("id").single();
      if (error) { if (created && userId) await admin.auth.admin.deleteUser(userId); throw new Error(error.message); }
      return out({ ok: true, patient_id: p.id, created, linked });
    }
    return fail("Ação inválida.");
  } catch (e) { return fail((e as Error).message || "Erro inesperado."); }
});
