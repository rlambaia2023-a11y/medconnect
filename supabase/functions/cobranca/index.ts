// ConsultaOn — cobrança automática da assinatura dos consultórios pelo Asaas.
// Ações (POST JSON):
//   {action:'assinar', clinic_id, plan_id, doc, name, email} → cria/atualiza o cliente e a assinatura; devolve o link de pagamento
//   {action:'trocar', clinic_id, plan_id}                    → troca o plano (cancela a assinatura atual e cria outra)
//   {action:'cancelar', clinic_id}                           → cancela a assinatura (o consultório segue no ar até "pago até")
//   {action:'atualizar', clinic_id}                          → busca no Asaas as cobranças da assinatura (reconciliação manual)
//   {action:'webhook_setup'}                                 → (master) cadastra/atualiza o webhook no Asaas
//   {action:'diagnostico'}                                   → (master) confere se a chave do Asaas funciona
//   webhook do Asaas: POST com header asaas-access-token     → registra o pagamento e ativa o consultório
// Segredos (Supabase → Edge Functions → Secrets): ASAAS_API_KEY (obrigatório), ASAAS_ENV = sandbox | production (padrão: sandbox).
import { createClient } from "npm:@supabase/supabase-js@2";
const SB_URL = Deno.env.get("SUPABASE_URL")!, SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SB_URL, SR, { auth: { persistSession: false } });
const KEY = (Deno.env.get("ASAAS_API_KEY") || "").trim();
const ENV = (Deno.env.get("ASAAS_ENV") || "sandbox").trim().toLowerCase() === "production" ? "production" : "sandbox";
const API = ENV === "production" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3";
const HOOK_URL = `${SB_URL}/functions/v1/cobranca`;
const TZ = "America/Sao_Paulo";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (m: string, s = 400) => out({ error: m }, s);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const fDate = (d: string) => d.split("-").reverse().join("/");

/* ---------- Asaas ---------- */
async function asaas(path: string, init: RequestInit = {}) {
  if (!KEY) throw new Error("Cobrança ainda não configurada (falta a chave do Asaas). Fale com o suporte ConsultaOn.");
  const r = await fetch(API + path, { ...init, headers: { access_token: KEY, "Content-Type": "application/json", "User-Agent": "ConsultaOn", ...(init.headers || {}) }, signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (j?.errors || []).map((e: any) => e.description).filter(Boolean).join(" ") || `Asaas respondeu ${r.status}.`;
    console.error("asaas", init.method || "GET", path, r.status, JSON.stringify(j).slice(0, 500));
    throw new Error(msg);
  }
  return j;
}

/* ---------- autenticação ---------- */
async function userOf(req: Request) {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data } = await admin.auth.getUser(jwt);
  return data?.user || null;
}
async function isMaster(user: any) {
  return !!(await admin.from("platform_admins").select("email").eq("email", (user?.email || "").toLowerCase()).maybeSingle()).data;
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
async function canManage(user: any, clinicId: string) {
  if (!user || !clinicId) return false;
  if (await isMaster(user)) return true;
  const m = (await admin.from("clinic_members").select("role").eq("clinic_id", clinicId).eq("user_id", user.id).maybeSingle()).data;
  /* pendente não assina para furar a aprovação: pagar não aprova o cadastro */
  return m?.role === "medico" && await clinicIsApproved(clinicId);
}

/* ---------- utilitários ---------- */
const onlyDigits = (s: unknown) => String(s ?? "").replace(/\D/g, "");
function validCpf(c: string) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); if (((s * 10) % 11) % 10 !== +c[n]) return false; }
  return true;
}
function validCnpj(c: string) {
  if (!/^\d{14}$/.test(c) || /^(\d)\1{13}$/.test(c)) return false;
  const calc = (n: number) => { const w = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const s = w.reduce((a, x, i) => a + x * +c[i], 0) % 11; return s < 2 ? 0 : 11 - s; };
  return calc(12) === +c[12] && calc(13) === +c[13];
}
async function plan(id: string) {
  const p = (await admin.from("billing_plans").select("*").eq("id", id).eq("active", true).maybeSingle()).data;
  if (!p) throw new Error("Plano inválido.");
  return p;
}
async function notify(clinicId: string, text: string) {
  await admin.from("notifications").insert({ clinic_id: clinicId, kind: "plano", text, link: "#/plano" });
}
const ref = (clinicId: string, planId: string) => `${clinicId}:${planId}`;
const parseRef = (s: unknown) => { const [clinic, plan] = String(s || "").split(":"); return { clinic: /^[0-9a-f-]{36}$/i.test(clinic) ? clinic : "", plan: plan || "" }; };

// grava/atualiza um pagamento do Asaas e, se pago, ativa o consultório
async function savePayment(p: any, fallback?: { clinic: string; plan: string }) {
  let { clinic, plan: planId } = parseRef(p.externalReference);
  if (!clinic && p.subscription) {
    const b = (await admin.from("clinic_billing").select("clinic_id,plan_id").eq("asaas_subscription_id", p.subscription).maybeSingle()).data;
    if (b) { clinic = b.clinic_id; planId = planId || b.plan_id; }
  }
  if (!clinic && fallback) ({ clinic, plan: planId } = fallback);
  if (!clinic) { console.error("pagamento sem consultório", p.id); return; }
  if (planId && !(await admin.from("billing_plans").select("id").eq("id", planId).maybeSingle()).data) planId = "";
  const paid = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"].includes(p.status);
  const row = {
    id: p.id, clinic_id: clinic, subscription_id: p.subscription || null, plan_id: planId || null,
    value: p.value, net_value: p.netValue ?? null, billing_type: p.billingType || null, status: p.status,
    due_date: p.dueDate, paid_at: paid ? new Date((p.clientPaymentDate || p.paymentDate || p.confirmedDate || today()) + "T12:00:00-03:00").toISOString() : null,
    invoice_url: p.invoiceUrl || null, bank_slip_url: p.bankSlipUrl || null, description: p.description || null, updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from("billing_payments").upsert(row);
  if (error) throw new Error(error.message);
  if (paid) {
    const { data: novo, error: e2 } = await admin.rpc("billing_apply_paid", { p_payment: p.id });
    if (e2) throw new Error(e2.message);
    if (novo) await notify(clinic, `Pagamento do ConsultaOn recebido. Seu plano está ativo até ${fDate(novo)}. Obrigado!`);
  }
  if (p.subscription) {
    const nd = (await admin.from("billing_payments").select("due_date").eq("subscription_id", p.subscription).not("status", "in", "(RECEIVED,CONFIRMED,RECEIVED_IN_CASH,REFUNDED,DELETED)").order("due_date").limit(1).maybeSingle()).data;
    await admin.from("clinic_billing").update({ next_due: nd?.due_date || null, updated_at: new Date().toISOString() }).eq("asaas_subscription_id", p.subscription);
  }
}

async function syncSubscription(subId: string, clinicId: string, planId: string) {
  const j = await asaas(`/subscriptions/${subId}/payments?limit=20`);
  for (const p of j.data || []) await savePayment(p, { clinic: clinicId, plan: planId });
  return (j.data || []).sort((a: any, b: any) => a.dueDate.localeCompare(b.dueDate));
}

async function createSubscription(clinic: any, billing: any, p: any) {
  // primeira cobrança: no fim do teste (se ainda em teste) ou no fim do período já pago; senão hoje
  const t = today();
  let due = t;
  if (clinic.plan_status === "teste" && clinic.trial_until) { const d = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(clinic.trial_until)); if (d > due) due = d; }
  if (clinic.plan_status === "ativo" && clinic.paid_until && clinic.paid_until > due) due = clinic.paid_until;
  const sub = await asaas("/subscriptions", { method: "POST", body: JSON.stringify({
    customer: billing.asaas_customer_id, billingType: "UNDEFINED", value: Number(p.price), nextDueDate: due, cycle: p.cycle,
    description: `ConsultaOn · plano ${p.name} · ${clinic.name}`.slice(0, 500), externalReference: ref(clinic.id, p.id),
  }) });
  await admin.from("clinic_billing").update({ plan_id: p.id, asaas_subscription_id: sub.id, status: "ativa", next_due: due, updated_at: new Date().toISOString() }).eq("clinic_id", clinic.id);
  const pays = await syncSubscription(sub.id, clinic.id, p.id);
  const open = pays.find((x: any) => !["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"].includes(x.status));
  return { subscription: sub.id, due, invoice_url: open?.invoiceUrl || null };
}

/* ---------- webhook ---------- */
async function webhook(req: Request) {
  const token = req.headers.get("asaas-access-token") || "";
  const ok = (await admin.from("app_secrets").select("value").eq("name", "asaas_webhook").maybeSingle()).data?.value;
  if (!ok || token !== ok) return fail("não autorizado", 401);
  const ev = await req.json().catch(() => null);
  if (!ev?.event) return out({ ok: true });
  const evId = String(ev.id || `${ev.event}:${ev.payment?.id}:${ev.payment?.status}:${ev.dateCreated || ""}`);
  const { error: dup } = await admin.from("billing_events").insert({ id: evId, event: ev.event, payment_id: ev.payment?.id || null });
  if (dup) return out({ ok: true, duplicate: true });
  try {
    if (ev.payment && String(ev.event).startsWith("PAYMENT_")) await savePayment(ev.payment);
    else if (ev.subscription && ev.event === "SUBSCRIPTION_DELETED") {
      await admin.from("clinic_billing").update({ status: "cancelada", updated_at: new Date().toISOString() }).eq("asaas_subscription_id", ev.subscription.id);
    }
  } catch (e) {
    // apaga o registro para o Asaas poder reenviar
    await admin.from("billing_events").delete().eq("id", evId);
    console.error("webhook", ev.event, (e as Error).message);
    return fail("erro ao processar", 500);
  }
  return out({ ok: true });
}

/* ---------- servidor ---------- */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("método não permitido", 405);
  if (req.headers.get("asaas-access-token") !== null) return webhook(req);
  let body: any;
  try { body = await req.json(); } catch { return fail("JSON inválido"); }
  const user = await userOf(req);
  if (!user) return fail("Entre no sistema de novo.", 401);
  try {
    const a = body.action;
    if (a === "webhook_setup" || a === "diagnostico") {
      if (!await isMaster(user)) return fail("Sem permissão.", 403);
      if (a === "diagnostico") { const acc = await asaas("/myAccount/commercialInfo").catch(async () => await asaas("/finance/balance")); return out({ ok: true, env: ENV, conta: acc?.name || acc?.companyName || null }); }
      let tok = (await admin.from("app_secrets").select("value").eq("name", "asaas_webhook").maybeSingle()).data?.value;
      if (!tok) { tok = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, ""); await admin.from("app_secrets").upsert({ name: "asaas_webhook", value: tok }); }
      const cfg = { name: "ConsultaOn", url: HOOK_URL, email: user.email, enabled: true, interrupted: false, apiVersion: 3, authToken: tok, sendType: "SEQUENTIALLY",
        events: ["PAYMENT_CREATED", "PAYMENT_UPDATED", "PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_OVERDUE", "PAYMENT_DELETED", "PAYMENT_RESTORED", "PAYMENT_REFUNDED", "PAYMENT_RECEIVED_IN_CASH_UNDONE", "SUBSCRIPTION_DELETED"] };
      const list = await asaas("/webhooks?limit=50");
      const ex = (list.data || []).find((w: any) => w.url === HOOK_URL);
      const w = ex ? await asaas(`/webhooks/${ex.id}`, { method: "PUT", body: JSON.stringify(cfg) }) : await asaas("/webhooks", { method: "POST", body: JSON.stringify(cfg) });
      return out({ ok: true, env: ENV, webhook: w.id, url: HOOK_URL });
    }

    const clinicId = String(body.clinic_id || "");
    if (!await canManage(user, clinicId)) return fail("Só o médico responsável pode mexer no plano.", 403);
    const clinic = (await admin.from("clinics").select("id,name,email,plan_status,trial_until,paid_until").eq("id", clinicId).single()).data;
    if (!clinic) return fail("Consultório não encontrado.", 404);
    let billing = (await admin.from("clinic_billing").select("*").eq("clinic_id", clinicId).maybeSingle()).data;

    if (a === "assinar") {
      const p = await plan(String(body.plan_id || ""));
      const doc = onlyDigits(body.doc), name = String(body.name || "").trim().slice(0, 120), email = String(body.email || "").trim().toLowerCase().slice(0, 160);
      if (!(validCpf(doc) || validCnpj(doc))) return fail("CPF ou CNPJ inválido.");
      if (name.length < 3) return fail("Informe o nome de quem paga.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("E-mail inválido.");
      if (billing?.status === "ativa" && billing.asaas_subscription_id) return fail("Você já tem uma assinatura ativa. Para mudar de plano, use Trocar plano.");
      const cust = { name, cpfCnpj: doc, email, externalReference: clinicId, notificationDisabled: false };
      let customerId = billing?.asaas_customer_id;
      if (customerId) await asaas(`/customers/${customerId}`, { method: "PUT", body: JSON.stringify(cust) });
      else customerId = (await asaas("/customers", { method: "POST", body: JSON.stringify(cust) })).id;
      const row = { clinic_id: clinicId, doc, payer_name: name, payer_email: email, asaas_customer_id: customerId, updated_at: new Date().toISOString() };
      const { error } = await admin.from("clinic_billing").upsert(row);
      if (error) throw new Error(error.message);
      billing = { ...billing, ...row };
      const r = await createSubscription(clinic, billing, p);
      return out({ ok: true, ...r });
    }

    if (!billing?.asaas_subscription_id) return fail("Você ainda não tem assinatura.");

    if (a === "trocar") {
      const p = await plan(String(body.plan_id || ""));
      if (p.id === billing.plan_id && billing.status === "ativa") return fail("Você já está nesse plano.");
      if (billing.status === "ativa") {
        await asaas(`/subscriptions/${billing.asaas_subscription_id}`, { method: "DELETE" }).catch((e) => { if (!/not found|não encontrad/i.test(e.message)) throw e; });
        await syncSubscription(billing.asaas_subscription_id, clinicId, billing.plan_id).catch(() => {});
      }
      const fresh = (await admin.from("clinics").select("id,name,email,plan_status,trial_until,paid_until").eq("id", clinicId).single()).data;
      const r = await createSubscription(fresh, billing, p);
      return out({ ok: true, ...r });
    }
    if (a === "cancelar") {
      if (billing.status !== "ativa") return fail("A assinatura já está cancelada.");
      await asaas(`/subscriptions/${billing.asaas_subscription_id}`, { method: "DELETE" });
      await admin.from("clinic_billing").update({ status: "cancelada", next_due: null, updated_at: new Date().toISOString() }).eq("clinic_id", clinicId);
      await syncSubscription(billing.asaas_subscription_id, clinicId, billing.plan_id).catch(() => {});
      return out({ ok: true });
    }
    if (a === "atualizar") {
      await syncSubscription(billing.asaas_subscription_id, clinicId, billing.plan_id);
      return out({ ok: true });
    }
    return fail("Ação desconhecida.");
  } catch (e) {
    return fail((e as Error).message || "Erro na cobrança.", 400);
  }
});
