// PsiCuidar — Face ID / biometria do aparelho (passkeys) como atalho de entrada. A senha continua valendo.
// login_options/login_verify: entra sem senha e recebe um token de uso único trocado pela sessão normal. reg_options/reg_verify/list/remove: só a própria pessoa logada.
// Só a chave pública fica no banco. Nenhuma foto ou dado biométrico sai do aparelho.
import { createClient } from "npm:@supabase/supabase-js@2";
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from "npm:@simplewebauthn/server@13";
import { isoBase64URL } from "npm:@simplewebauthn/server@13/helpers";
const SB = Deno.env.get("SUPABASE_URL")!, SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SB, SR, { auth: { persistSession: false } });
const SITE = (Deno.env.get("SITE_URL") || "https://psicuidar-web-production.up.railway.app").replace(/\/$/, ""), RPID = new URL(SITE).hostname;
const cors = { "Access-Control-Allow-Origin": SITE, "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (m: string, s = 400) => out({ error: m }, s);
const uuid = /^[0-9a-f-]{36}$/i;
const ok = <T>(r: { data: T; error: any }) => { if (r.error) throw new Error(r.error.message); return r.data; };
function aparelho(ua: string) {
  const so = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) ? "Mac" : "Aparelho";
  const nav = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return nav ? `${so} · ${nav}` : so;
}
async function newChallenge(challenge: string, purpose: string, user_id: string | null) {
  await admin.from("passkey_challenges").delete().lt("expires_at", new Date().toISOString());
  return (ok(await admin.from("passkey_challenges").insert({ challenge, purpose, user_id }).select("id").single()) as any).id;
}
async function takeChallenge(id: unknown, purpose: string, userId: string | null) {
  if (typeof id !== "string" || !uuid.test(id)) return null;
  const c: any = (ok(await admin.from("passkey_challenges").delete().eq("id", id).eq("purpose", purpose).select("*")) as any[])[0];
  return c && new Date(c.expires_at) > new Date() && (!userId || c.user_id === userId) ? c : null;
}
const listOf = async (uid: string) => ok(await admin.from("user_passkeys").select("id,device,created_at,last_used_at").eq("user_id", uid).order("created_at", { ascending: false }));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("Método não permitido", 405);
  let b: any; try { b = await req.json(); } catch { return fail("Dados inválidos."); }
  try {
    if (b.action === "login_options") {
      const o = await generateAuthenticationOptions({ rpID: RPID, userVerification: "required" });
      return out({ flow: await newChallenge(o.challenge, "login", null), options: o });
    }
    if (b.action === "login_verify") {
      const ch = await takeChallenge(b.flow, "login", null);
      if (!ch) return fail("O tempo para confirmar acabou. Toque de novo em “Entrar com biometria”.");
      if (typeof b.response?.id !== "string") return fail("Resposta do aparelho inválida.");
      const cred: any = ok(await admin.from("user_passkeys").select("*").eq("credential_id", b.response.id).maybeSingle());
      if (!cred) return fail("Esta biometria não está ativada aqui. Entre com e-mail e senha e ative de novo.", 401);
      const v = await verifyAuthenticationResponse({ response: b.response, expectedChallenge: ch.challenge, expectedOrigin: SITE, expectedRPID: RPID, requireUserVerification: true,
        credential: { id: cred.credential_id, publicKey: isoBase64URL.toBuffer(cred.public_key), counter: Number(cred.counter), transports: cred.transports } });
      if (!v.verified) return fail("Não foi possível confirmar sua identidade. Use e-mail e senha.", 401);
      const { data: u } = await admin.auth.admin.getUserById(cred.user_id);
      if (!u?.user?.email) return fail("Conta não encontrada.", 404);
      await admin.from("user_passkeys").update({ counter: v.authenticationInfo.newCounter, last_used_at: new Date().toISOString() }).eq("id", cred.id);
      const { data: g, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
      if (error || !g?.properties?.hashed_token) return fail("Biometria confirmada, mas não deu para abrir a sessão. Entre com e-mail e senha.", 500);
      return out({ token_hash: g.properties.hashed_token });
    }
    const { data: m } = await admin.auth.getUser((req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""));
    const me = m?.user; if (!me) return fail("Entre na sua conta.", 401);
    if (b.action === "reg_options") {
      const mine: any[] = ok(await admin.from("user_passkeys").select("credential_id,transports").eq("user_id", me.id)) as any[];
      const o = await generateRegistrationOptions({ rpName: "PsiCuidar", rpID: RPID, userName: me.email!, userDisplayName: String(me.user_metadata?.name || me.email), userID: new TextEncoder().encode(me.id), attestationType: "none",
        excludeCredentials: mine.map(c => ({ id: c.credential_id, transports: c.transports })), authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" } });
      return out({ flow: await newChallenge(o.challenge, "register", me.id), options: o });
    }
    if (b.action === "reg_verify") {
      const ch = await takeChallenge(b.flow, "register", me.id);
      if (!ch) return fail("O tempo para confirmar acabou. Tente de novo.");
      const v = await verifyRegistrationResponse({ response: b.response, expectedChallenge: ch.challenge, expectedOrigin: SITE, expectedRPID: RPID, requireUserVerification: true });
      if (!v.verified || !v.registrationInfo) return fail("Não deu para confirmar a biometria. Tente de novo.");
      const c = v.registrationInfo.credential;
      ok(await admin.from("user_passkeys").insert({ user_id: me.id, credential_id: c.id, public_key: isoBase64URL.fromBuffer(c.publicKey), counter: c.counter,
        transports: Array.isArray(b.response?.response?.transports) ? b.response.response.transports.slice(0, 6).map(String) : [], device: aparelho(req.headers.get("user-agent") || "") }).select("id"));
      return out({ ok: true });
    }
    if (b.action === "list") return out({ list: await listOf(me.id) });
    if (b.action === "remove") {
      if (!uuid.test(String(b.id || ""))) return fail("Aparelho inválido.");
      ok(await admin.from("user_passkeys").delete().eq("id", b.id).eq("user_id", me.id).select("id"));
      return out({ list: await listOf(me.id) });
    }
    return fail("Ação inválida.");
  } catch (e) { console.error(e); return fail("Não foi possível concluir agora. Tente de novo.", 500); }
});
